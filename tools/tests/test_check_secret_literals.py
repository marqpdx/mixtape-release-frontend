"""Tests for tools/check_secret_literals.py.

Every fake value is assembled at run time, so this file never holds a literal the
checker would refuse and needs no allowance of its own. None is a real secret.

Run from the repository root:
    python3 -m unittest discover -s tools/tests -p "test_check_secret_literals.py"
"""

from __future__ import annotations

import contextlib
import io
import re
import sys
import tempfile
import unittest
from unittest.mock import patch
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import check_secret_literals as csl  # noqa: E402

SETTINGS = "app/mixtape/settings/fake.py"
COMMAND = "app/accounts/management/commands/fake_cmd.py"
OTHER = "app/accounts/views.py"


def fake(n: int = 24) -> str:
    """A random-looking mixed-case alphanumeric fake, built at run time."""
    alphabet = "aB3dE5fG7hJ9" + "kL2mN4pQ6rS8" + "tU1vW0xYz"
    return "".join(alphabet[(i * 7 + 3) % len(alphabet)] for i in range(n))


def no_allow() -> csl.Allowlist:
    return csl.Allowlist(exclude=[], entries=[], placeholders=[])


def rules(findings: list[csl.Finding]) -> list[str]:
    return [f.rule for f in findings]


class PatternRules(unittest.TestCase):
    def check(self, text: str, rule: str) -> None:
        found = csl.scan_text("docs/notes.md", text, no_allow())
        self.assertIn(rule, rules(found), text)

    def test_private_key_block(self):
        self.check("-----BEGIN " + "RSA " + "PRIVATE KEY-----", "private-key-block")
        self.check("-----BEGIN " + "OPENSSH " + "PRIVATE KEY-----", "private-key-block")

    def test_aws_access_key(self):
        self.check("key = " + "AK" + "IA" + "X" * 16, "aws-access-key")

    def test_provider_keys(self):
        self.check("OPENAI=" + "sk" + "-" + fake(32), "provider-key")
        self.check("ANTHROPIC=" + "sk" + "-ant-" + fake(32), "provider-key")

    def test_github_and_slack_tokens(self):
        self.check("t=" + "gh" + "p_" + "A1" * 18, "github-token")
        self.check("t=" + "xo" + "xb-" + "1234-" + fake(12), "slack-token")

    def test_session_handle(self):
        uuid = "-".join(["1a2b3c4d", "5e6f", "7a8b", "9c0d", "1e2f3a4b5c6d"])
        self.check("codex " + "resume " + uuid, "session-handle")
        self.check("claude " + "--resume " + uuid, "session-handle")

    def test_high_entropy_string(self):
        self.check('x = "' + fake(40) + '"', "high-entropy-string")

    def test_high_entropy_skips_hex_identifiers_and_paths(self):
        for value in ["0123456789abcdef" * 3, "help-fidelity-01/run/blocks/argus/api",
                      "offline_diagnostic_lower_threshold_version_2", "abcdefghijklmnopqrstuvwxyz012345"]:
            found = csl.scan_text("docs/notes.md", f'x = "{value}"', no_allow())
            self.assertNotIn("high-entropy-string", rules(found), value)


class SecretAssignment(unittest.TestCase):
    def found(self, path: str, src: str, allow: csl.Allowlist | None = None) -> list[csl.Finding]:
        return [f for f in csl.scan_text(path, src, allow or no_allow()) if f.rule == "secret-assignment"]

    def test_assignment_in_settings(self):
        f = self.found(SETTINGS, f'DB_PASSWORD = "{fake(12)}"\n')
        self.assertEqual([(x.line, x.name) for x in f], [(1, "DB_PASSWORD")])

    def test_bootstrap_shape_in_management_command(self):
        src = f'def handle(self):\n    User.objects.create_superuser("root", password="{fake(12)}")\n'
        self.assertEqual([x.line for x in self.found(COMMAND, src)], [2])

    def test_getenv_default(self):
        src = f'import os\nSECRET_KEY = os.getenv("DJANGO_SECRET_KEY", "{fake(16)}")\n'
        self.assertEqual([x.name for x in self.found(SETTINGS, src)], ["DJANGO_SECRET_KEY"])
        src = f'import os\nX = os.environ.get("API_TOKEN", "{fake(16)}")\n'
        self.assertEqual([x.name for x in self.found(SETTINGS, src)], ["API_TOKEN"])

    def test_dict_key_annassign_and_default_argument(self):
        src = (f'CONF = {{"client_secret": "{fake(12)}"}}\n'
               f'TOKEN: str = "{fake(12)}"\n'
               f'def f(api_key="{fake(12)}"):\n    pass\n')
        self.assertEqual([x.line for x in self.found(SETTINGS, src)], [1, 2, 3])

    def test_not_outside_settings_and_commands(self):
        self.assertEqual(self.found(OTHER, f'password = "{fake(12)}"\n'), [])

    def test_short_values_env_reads_and_non_secret_names_pass(self):
        src = ('import os\nPASSWORD_MIN = "abc"\n'
               'DB_PASSWORD = os.getenv("DB_PASSWORD")\n'
               f'USERNAME = "{fake(12)}"\n')
        self.assertEqual(self.found(SETTINGS, src), [])

    def test_placeholder_and_named_allowance(self):
        allow = csl.Allowlist(
            exclude=[],
            entries=[{"paths": [SETTINGS], "rules": ["secret-assignment"], "names": ["LIVEKIT_API_SECRET"],
                      "reason": "test"}],
            placeholders=[re.compile("dev-only", re.I)],
        )
        src = (f'import os\nA = os.getenv("LIVEKIT_API_SECRET", "{fake(10)}")\n'
               f'B = os.getenv("DJANGO_SECRET_KEY", "dev-only-{fake(6)}")\n'
               f'C = os.getenv("OTHER_SECRET", "{fake(10)}")\n')
        self.assertEqual([x.name for x in self.found(SETTINGS, src, allow)], ["OTHER_SECRET"])


class Allowlist(unittest.TestCase):
    def test_exclude_and_path_glob(self):
        allow = csl.Allowlist(
            exclude=["tools/eval/**/runs/"],
            entries=[{"paths": ["app/**/tests/*.py"], "rules": ["aws-access-key"], "reason": "test"}],
            placeholders=[],
        )
        line = "AK" + "IA" + "Q" * 16
        self.assertEqual(csl.scan_text("tools/eval/x/runs/a/b.json", line, allow), [])
        self.assertEqual(csl.scan_text("app/foo/tests/test_x.py", line, allow), [])
        self.assertEqual(rules(csl.scan_text("app/foo/views.py", line, allow)), ["aws-access-key"])

    def test_repo_allowlist_loads_and_every_entry_has_a_reason(self):
        allow = csl.load_allowlist()
        self.assertTrue(allow.excluded("apps/mixtape/.next/static/out.js"))
        self.assertFalse(allow.excluded("apps/mixtape/src/lib/auth.ts"))

    def test_entry_without_reason_is_refused(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "a.toml"
            p.write_text('[[allow]]\npaths = ["x"]\nrules = ["provider-key"]\n')
            with self.assertRaises(SystemExit):
                csl.load_allowlist(p)

    def test_frontend_allowances_do_not_allow_known_token_shapes(self):
        allow = csl.load_allowlist()
        for path in ["apps/mobile/google-services.json", "pre-tests/accessibility-second-pass.cjs"]:
            self.assertEqual(csl.scan_text(path, 'value="' + fake(40) + '"', allow), [])
            token = "sk" + "-" + fake(40)
            self.assertIn("provider-key", rules(csl.scan_text(path, 'value="' + token + '"', allow)))


class Output(unittest.TestCase):
    def test_reports_file_line_rule_and_never_the_value(self):
        secret = fake(20)
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "leak.txt"
            p.write_text("ok\nkey: " + "sk" + "-" + secret + "\n")
            out = io.StringIO()
            with patch.object(csl, "ROOT", Path(d)), contextlib.redirect_stdout(out):
                code = csl.main([str(p)])
        self.assertEqual(code, 1)
        self.assertIn(":2 provider-key", out.getvalue())
        self.assertNotIn(secret, out.getvalue())
        self.assertNotIn(secret[:8], out.getvalue())



class FileSelection(unittest.TestCase):
    def test_protected_and_excluded_paths_are_filtered_before_read(self):
        names = ["archive." + "kdbx", "backup." + "keyx", "Locker/entry.txt",
                 "Keys/entry.txt", "apps/mixtape/.next/out.js", "safe.ts"]
        allow = csl.load_allowlist()
        with patch.object(csl, "_git", return_value=("\0".join(names) + "\0").encode()), \
                patch.object(csl, "read_worktree_file", return_value="safe") as read:
            self.assertEqual(csl.tracked_files(allow), [("safe.ts", "safe")])
        read.assert_called_once_with("safe.ts")

    def test_symlink_and_oversize_files_are_not_read(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "source.ts").write_text("safe")
            (root / "link.ts").symlink_to(root / "source.ts")
            (root / "linked-directory").symlink_to(root, target_is_directory=True)
            (root / "large.txt").write_text("a" * (csl.MAX_BYTES + 1))
            with patch.object(csl, "ROOT", root), patch.object(Path, "read_bytes", side_effect=AssertionError("read forbidden")):
                self.assertIsNone(csl.read_worktree_file("link.ts"))
                self.assertIsNone(csl.read_worktree_file("linked-directory/source.ts"))
                self.assertIsNone(csl.read_worktree_file("large.txt"))

    def test_explicit_outside_and_parent_paths_do_not_read(self):
        with patch.object(csl, "read_worktree_file") as read:
            self.assertEqual(csl.given_files(["../outside.ts"], no_allow()), [])
            with self.assertRaises(ValueError):
                csl.given_files(["/outside-the-repo.ts"], no_allow())
        read.assert_not_called()

    def test_staged_symlink_does_not_read_blob(self):
        calls = []
        def git(*args):
            calls.append(args)
            if args[0] == "diff":
                return b"link.ts\0"
            if args[0] == "ls-files":
                return b"120000 abc123 0\tlink.ts\0"
            raise AssertionError("blob content was accessed")
        with patch.object(csl, "_git", side_effect=git):
            self.assertEqual(csl.staged_files(no_allow()), [])
        self.assertEqual(len(calls), 2)

    def test_bad_configuration_blocks_without_source_output(self):
        out = io.StringIO()
        with patch.object(csl, "load_allowlist", side_effect=ValueError("synthetic parse detail")), \
                contextlib.redirect_stderr(out):
            self.assertEqual(csl.main(["--staged"]), 2)
        self.assertIn("commit blocked", out.getvalue())
        self.assertNotIn("synthetic parse detail", out.getvalue())


class HookIntegration(unittest.TestCase):
    def setUp(self):
        import os
        import shutil
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name).resolve()
        self.env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
        self.env["PYTHONDONTWRITEBYTECODE"] = "1"
        self.run_git("init", "-q")
        self.run_git("config", "user.name", "Synthetic test")
        self.run_git("config", "user.email", "synthetic@example.invalid")
        self.run_git("config", "commit.gpgsign", "false")
        self.run_git("config", "core.hooksPath", ".git/hooks")
        for rel in ["tools/check_secret_literals.py", "tools/secret-literals.toml",
                    "tools/hooks/pre-commit", "tools/install-hooks.sh"]:
            target = self.root / rel
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(csl.ROOT / rel, target)
        self.secret = "sk" + "-" + fake(40)

    def run_git(self, *args, check=True):
        import subprocess
        return subprocess.run(["git", *args], cwd=self.root, env=self.env,
                              capture_output=True, text=True, check=check)

    def run_installer(self):
        import subprocess
        return subprocess.run(["bash", "tools/install-hooks.sh"], cwd=self.root,
                              env=self.env, capture_output=True, text=True)

    def test_commit_blocks_staged_leak_despite_clean_worktree(self):
        self.assertEqual(self.run_installer().returncode, 0)
        leak = self.root / "sample.ts"
        leak.write_text('export const key = "' + self.secret + '";\n')
        self.run_git("add", "sample.ts")
        leak.write_text('export const message = "safe";\n')
        result = self.run_git("commit", "-m", "synthetic staged leak", check=False)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("sample.ts:1 provider-key", result.stdout + result.stderr)
        self.assertNotIn(self.secret, result.stdout + result.stderr)
        self.run_git("add", "sample.ts")
        result = self.run_git("commit", "-m", "synthetic safe commit", check=False)
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_installer_is_idempotent_and_preserves_foreign_hook(self):
        target = self.root / ".git/hooks/pre-commit"
        target.write_text("#!/bin/sh\nexit 0\n")
        self.assertNotEqual(self.run_installer().returncode, 0)
        self.assertEqual(target.read_text(), "#!/bin/sh\nexit 0\n")
        target.unlink()
        self.assertEqual(self.run_installer().returncode, 0)
        self.assertEqual(self.run_installer().returncode, 0)
        self.assertEqual(target.readlink(), self.root / "tools/hooks/pre-commit")

    def test_custom_hooks_path(self):
        self.run_git("config", "core.hooksPath", "custom-hooks")
        self.assertEqual(self.run_installer().returncode, 0)
        self.assertTrue((self.root / "custom-hooks/pre-commit").is_symlink())

    def test_missing_python_blocks_commit(self):
        import subprocess
        self.assertEqual(self.run_installer().returncode, 0)
        binaries = self.root / "binaries"
        binaries.mkdir()
        import shutil
        (binaries / "git").symlink_to(shutil.which("git"))
        env = dict(self.env, PATH=str(binaries))
        result = subprocess.run(["/bin/bash", str(self.root / ".git/hooks/pre-commit")],
                                cwd=self.root, env=env, capture_output=True, text=True)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("commit blocked", result.stderr)

    def test_tracked_scan_fails_on_leak_without_printing_value(self):
        import subprocess
        (self.root / "sample.ts").write_text('const key = "' + self.secret + '";\n')
        self.run_git("add", "sample.ts")
        result = subprocess.run([sys.executable, "tools/check_secret_literals.py"],
                                cwd=self.root, env=self.env, capture_output=True, text=True)
        self.assertEqual(result.returncode, 1)
        self.assertIn("provider-key", result.stdout)
        self.assertNotIn(self.secret, result.stdout + result.stderr)

    def test_staged_deletions_are_not_read(self):
        with patch.object(csl, "ROOT", self.root):
            (self.root / "safe.ts").write_text("safe")
            self.run_git("add", "safe.ts")
            self.run_git("commit", "-m", "synthetic baseline")
            self.run_git("rm", "safe.ts")
            self.assertEqual(csl.staged_files(no_allow()), [])


if __name__ == "__main__":
    unittest.main()
