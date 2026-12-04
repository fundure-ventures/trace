#!/usr/bin/env python3
"""Real Trace/Sparkle updates over loopback. No release credentials or publishing."""

import argparse
import contextlib
import http.server
import json
import os
from pathlib import Path
import plistlib
import shlex
import shutil
import signal
import subprocess
import tempfile
import threading
import time
import uuid
import xml.etree.ElementTree as ET


ROOT = Path(__file__).resolve().parents[2]
SIGN_UPDATE = ROOT / ".build/artifacts/sparkle/Sparkle/bin/sign_update"
LSREGISTER = Path(
    "/System/Library/Frameworks/CoreServices.framework/Frameworks/"
    "LaunchServices.framework/Support/lsregister"
)
TIMEOUT = 60


def run(*args, **kwargs):
    try:
        return subprocess.run(
            [str(arg) for arg in args], check=True, capture_output=True, text=True, **kwargs
        ).stdout.strip()
    except subprocess.CalledProcessError as error:
        raise RuntimeError(
            f"{args[0]} failed ({error.returncode}):\n{error.stderr or error.stdout}"
        ) from error


def wait_for(description, predicate):
    deadline = time.monotonic() + TIMEOUT
    while time.monotonic() < deadline:
        result = predicate()
        if result:
            return result
        time.sleep(0.05)
    raise AssertionError(f"Timed out waiting for {description}")


class Feed(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        body = self.server.assets.get(self.path)
        if body is None:
            self.send_error(404)
            return
        self.server.requests.append(self.path)
        self.send_response(200)
        self.send_header("Content-Length", str(len(body)))
        self.send_header(
            "Content-Type", "application/xml" if self.path.endswith(".xml") else "application/zip"
        )
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_):
        pass


class Scenario:
    def __init__(self, binary_directory, name):
        self.root = Path(tempfile.mkdtemp(prefix="trace-updater-")).resolve()
        self.identifier = f"com.traceproject.updater-test.{uuid.uuid4().hex}"
        self.name = name
        self.binary_directory = binary_directory
        self.app = self.root / "installed/Trace Updater Test.app"
        self.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Feed)
        self.server.assets = {}
        self.server.requests = []
        self.server_thread = threading.Thread(target=self.server.serve_forever)
        self.server_thread.start()
        self.feed_url = f"http://localhost:{self.server.server_port}/appcast.xml"
        (self.root / "events").mkdir()

    def events(self):
        records = [json.loads(path.read_text()) for path in (self.root / "events").glob("*.json")]
        failures = [r for r in records if r["event"] == "failed"]
        if failures:
            raise AssertionError(f"App probe failed: {failures}")
        return records

    def event(self, event, **fields):
        return wait_for(
            f"{self.name}: {event} {fields}",
            lambda: next(
                (r for r in self.events() if r["event"] == event
                 and all(r.get(key) == value for key, value in fields.items())),
                None,
            ),
        )

    def send(self, name):
        command_id = uuid.uuid4().hex
        temporary = self.root / "next-command"
        temporary.write_text(f"{command_id} {name}")
        temporary.replace(self.root / "command")
        return command_id

    def command(self, name):
        return self.event("ack", commandID=self.send(name))

    def make_app(self, app, build):
        contents = app / "Contents"
        for directory in ("MacOS", "Frameworks", "Resources"):
            (contents / directory).mkdir(parents=True)
        shutil.copy2(self.binary_directory / "trace", contents / "MacOS/trace")
        framework = contents / "Frameworks/Sparkle.framework"
        run("ditto", self.binary_directory / "Sparkle.framework", framework)
        (framework / "XPCServices").unlink(missing_ok=True)
        shutil.rmtree(framework / "Versions/B/XPCServices", ignore_errors=False)
        run("ditto", ROOT / "apps/trace-macos/WebCanvas/dist", contents / "Resources/WebCanvas")
        run(ROOT / "tools/copy-swiftpm-resource-bundles", self.binary_directory, contents / "Resources")
        with (ROOT / "apps/trace-macos/Trace-Info.plist").open("rb") as source:
            info = plistlib.load(source)
        for key in ("CFBundleDocumentTypes", "UTExportedTypeDeclarations"):
            info.pop(key, None)
        info.update({
            "CFBundleIdentifier": self.identifier,
            "CFBundleName": "Trace Updater Test",
            "CFBundleDisplayName": "Trace Updater Test",
            "CFBundleVersion": str(build),
            "CFBundleShortVersionString": f"0.0.{build}",
            "SUPublicEDKey": (self.root / "test-key.pub").read_text(),
            "SUFeedURL": self.feed_url,
            "TraceUpdaterTestDirectory": str(self.root),
            "NSAppTransportSecurity": {
                "NSAllowsLocalNetworking": True,
                "NSExceptionDomains": {"localhost": {"NSExceptionAllowsInsecureHTTPLoads": True}},
            },
        })
        with (contents / "Info.plist").open("wb") as target:
            plistlib.dump(info, target)
        (contents / "Resources/update-payload").write_text(f"payload-{build}")
        env = os.environ.copy()
        # Never use the caller's release identity or entitlements for suite fixtures.
        env.pop("TRACE_CODE_SIGN_IDENTITY", None)
        env.pop("TRACE_CODE_SIGN_ENTITLEMENTS", None)
        run(ROOT / "tools/sign-app", app, env=env)
        run("codesign", "--verify", "--deep", "--strict", app)

    def prepare(self):
        # The test-only binary generates an ephemeral Ed25519 key, not a Keychain entry.
        run(self.binary_directory / "trace", "--generate-updater-test-key", self.root)
        self.make_app(self.app, 1)
        candidate = self.root / "candidate/Trace Updater Test.app"
        self.make_app(candidate, 2)
        archive = self.root / "Trace-0.0.2-2.zip"
        run("ditto", "-c", "-k", "--sequesterRsrc", "--keepParent", candidate, archive)
        signer = self.root / "sign-update"
        signer.write_text(
            "#!/bin/bash\nexec " + shlex.quote(str(SIGN_UPDATE))
            + " --ed-key-file " + shlex.quote(str(self.root / "test-key")) + ' "$@"\n'
        )
        signer.chmod(0o700)
        env = dict(os.environ, TRACE_SPARKLE_SIGN_UPDATE=str(signer))
        run(ROOT / "tools/generate-appcast", "0.0.2", "2", self.root, env=env)
        feed = ET.parse(self.root / "appcast.xml")
        enclosure = feed.find(".//enclosure")
        assert enclosure is not None, "Production appcast must contain an enclosure"
        enclosure.set("url", f"http://localhost:{self.server.server_port}/update.zip")
        payload = archive.read_bytes()
        if self.name == "invalid-signature":
            # Keep a valid ZIP, but change the signed bytes and advertised length.
            payload += b"not-signed"
            enclosure.set("length", str(len(payload)))
        self.server.assets = {
            "/appcast.xml": ET.tostring(feed.getroot(), encoding="utf-8", xml_declaration=True),
            "/update.zip": payload,
        }

    def launch(self):
        # Do not let a command from the previous process replay on relaunch.
        (self.root / "command").unlink(missing_ok=True)
        previous_pids = {r["pid"] for r in self.events() if r["event"] == "launched"}
        run(
            "open", "-n", "-g",
            "--stdout", self.root / "stdout.log", "--stderr", self.root / "stderr.log",
            self.app,
        )
        return wait_for(
            "new test process launch",
            lambda: next(
                (r for r in self.events() if r["event"] == "launched"
                 and r["build"] == "1" and r["pid"] not in previous_pids),
                None,
            ),
        )

    def assert_original(self, original_pid):
        status = self.command("status")
        assert status["pid"] == original_pid and status["build"] == "1", status
        with (self.app / "Contents/Info.plist").open("rb") as source:
            assert plistlib.load(source)["CFBundleVersion"] == "1"
        assert not any(e["event"] == "launched" and e["build"] == "2" for e in self.events())
        return status

    def assert_updated(self, original_pid):
        restarted = self.event("launched", build="2")
        assert restarted["pid"] != original_pid, "Update must launch a new process"
        assert Path(restarted["bundle"]) == self.app, "Update must replace the installed copy"
        wait_for("old process exit", lambda: not process_exists(original_pid))
        status = self.command("status")
        assert status["build"] == "2" and status["versionLabel"] == "0.0.2", status
        with (self.app / "Contents/Info.plist").open("rb") as source:
            assert plistlib.load(source)["CFBundleVersion"] == "2"
        assert (self.app / "Contents/Resources/update-payload").read_text() == "payload-2"
        run("codesign", "--verify", "--deep", "--strict", self.app)

    def exercise(self):
        old_pid = self.launch()["pid"]
        assert self.command("status")["idle"]
        if self.name in ("open-trace", "copy"):
            assert self.command("open")["documentOpen"]
            documents = list((self.root / "Drawings").glob("*.traceboard"))
            assert documents, "A real saved trace must exist before downloading"
            self.command("check")
            assert self.event("downloaded", build="1")["deferred"], "Open trace did not defer installation"
            assert not self.assert_original(old_pid)["idle"]
            if self.name == "copy":
                # Leave only copy finalization active, then release the final blocker.
                assert self.command("copy-start")["copyActive"]
                closed = self.command("close")
                assert not closed["documentOpen"] and not closed["idle"], closed
                self.assert_original(old_pid)
                self.command("copy-end")
            else:
                self.command("close")
            self.assert_updated(old_pid)
            assert all(p.exists() for p in documents), "Update removed a saved trace"
        elif self.name == "approval":
            status = self.command("check-with-approval")
            assert not status["automatic"], status
            assert self.event("offered", build="1")["standardUI"]
            self.assert_original(old_pid)
            assert "/update.zip" not in self.server.requests, "Opt-out still downloaded an update"
            self.send("quit")
            wait_for("opt-out process exit", lambda: not process_exists(old_pid))
            self.launch()
            assert not self.command("status")["automatic"], "Opt-out did not survive relaunch"
        elif self.name == "invalid-signature":
            self.command("check")
            failure = self.event("cycle-finished", build="1")
            assert any(
                error["domain"] == "SUSparkleErrorDomain" and error["code"] in (3001, 3002)
                for error in failure["errors"]
            ), failure
            self.assert_original(old_pid)
            assert self.command("open")["documentOpen"], "Old app must remain usable"
            self.command("close")
        else:
            self.command("check")
            assert not self.event("downloaded", build="1")["deferred"]
            self.assert_updated(old_pid)
        assert "/appcast.xml" in self.server.requests, "Sparkle never fetched the feed"

    def close(self):
        cache = Path.home() / "Library/Caches" / self.identifier
        try:
            try:
                # Include Sparkle helpers copied into this scenario's private cache.
                prefixes = (str(self.root) + "/", str(cache) + "/")
                for line in run("ps", "-ax", "-o", "pid=,command=").splitlines():
                    parts = line.strip().split(maxsplit=1)
                    if len(parts) == 2 and parts[1].startswith(prefixes):
                        with contextlib.suppress(ProcessLookupError):
                            os.kill(int(parts[0]), signal.SIGTERM)
                        wait_for("test process cleanup", lambda: not process_exists(int(parts[0])))
            finally:
                self.server.shutdown()
                self.server.server_close()
                self.server_thread.join()
            run(LSREGISTER, "-u", self.app)
            # Sparkle preferences/caches use only this run's unique test identifier.
            deleted = subprocess.run(
                ["defaults", "delete", self.identifier], capture_output=True, text=True
            )
            if deleted.returncode not in (0, 1):
                raise RuntimeError(deleted.stderr)
            if cache.exists():
                shutil.rmtree(cache)
        finally:
            shutil.rmtree(self.root)


def process_exists(pid):
    try:
        os.kill(pid, 0)
        return True
    except ProcessLookupError:
        return False


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("binary_directory", type=Path)
    parser.add_argument(
        "--case", choices=("idle", "open-trace", "copy", "approval", "invalid-signature")
    )
    args = parser.parse_args()
    cases = [args.case] if args.case else ("idle", "open-trace", "copy", "approval", "invalid-signature")
    for name in cases:
        scenario = Scenario(args.binary_directory.resolve(), name)
        try:
            scenario.prepare()
            scenario.exercise()
            print(f"PASS updater e2e: {name}", flush=True)
        except Exception:
            for path in (scenario.root / "events").glob("*.json"):
                print(path.read_text(), flush=True)
            for name in ("stdout.log", "stderr.log"):
                path = scenario.root / name
                if path.exists():
                    print(path.read_text()[-8000:], flush=True)
            raise
        finally:
            scenario.close()


if __name__ == "__main__":
    main()
