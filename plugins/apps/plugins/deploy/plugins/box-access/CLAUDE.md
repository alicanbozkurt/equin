# box-access

Agent access to a deployed site's box (its server). Design:
[`research/2026-11-25-global-box-investigation-access.md`](../../../../../../research/2026-11-25-global-box-investigation-access.md).
This plugin is **tier 1, read-only**. Tiers 2 (site) and 3 (root) are windows
the user opens with Touch ID; they come with the shared `privileged-access`
primitive and are not built yet.

**Investigating a box: `./equin box run '<command>'` / `./equin box sql '<sql>'`**
(`framework/cli/box`). Never the deploy key.

## The account is the guard

Converge (`framework/cli/deploy`, steps 10 and 11) installs it on every deploy,
from `inspectAccessConvergeSh` / `inspectSelfTestSh` (core):

- **`equin-inspect`**, a system account with no password. It joins
  `systemd-journal` (every unit's journal) and `adm` (`/var/log`).
- **Its key** has the line
  `restrict,command="/usr/local/lib/equin/inspect-shell" ssh-ed25519 …`.
  - `restrict` allows no forwarding, no PTY and no user rc.
  - **Its home is root's** (755, every file in it root-owned), so it can
    neither rename `~/.ssh` to swap in a key without the forced command nor
    plant a `~/.bashrc`. Ubuntu's bash sources `~/.bashrc` for an sshd
    command, so a planted one could shadow `logger` in the audit. Its scratch
    space is `/tmp`.
- **No cron or at jobs.** The account is listed in `/etc/cron.deny` and
  `/etc/at.deny`, and converge fails if an `allow` file lists it. A cron job
  runs in `cron.service`, outside the account's slice, so it would escape the
  IP block, the bounds and the audit.
- **`inspect-shell`** (the forced command):
  - It first re-executes itself under `env -i` (fixed `PATH`, no inherited
    functions).
  - It refuses unless `/proc/self/cgroup` is under `user-<uid>.slice`, the
    only place its limits hold.
  - It decodes the `v1 <conversation> <base64>` request (`encodeInspectRequest`).
  - It reads its **run id**: `<boot id>-<pid>-<start time>`, its own process
    identity (`inspectRunSh`). Every entry of the session carries it as
    `INSPECT_RUN`, so the audit pairs them by it, never by journald's
    `_SYSTEMD_SESSION` (sometimes dropped) or the command's hash.
  - It writes a journald entry (`SYSLOG_IDENTIFIER=equin-inspect`) with the
    run, the conversation, the command's sha256 and its base64. If that write
    fails, it refuses to run the command.
  - It runs the command with `bash -c` under a 120 s timeout, a 16 MB stdout
    cap, and `ulimit -f` 64 MB.
  - It writes an end entry (exit code, duration, bytes).
  - It ends stderr with `@@equin-inspect-exit <code>`. The session exits 0,
    so a command's own non-zero exit keeps its stdout.
- **The account's slice** (`user-<uid>.slice.d/50-equin-inspect.conf`):
  `IPAddressDeny=any`, CPU 50 %, 512 MB, 64 tasks.
  - With no IP, the account cannot reach the gateway's loopback port, where an
    unforwarded request counts as the **owner** (it could stop backends).
  - It cannot reach anything else either.
  - Unix sockets (journald, Postgres through `inspect-sql`) still work.
- **A polkit rule** refuses the account every action. `systemctl restart` and
  the like need no password prompt to fail.
- **ACLs**, each set by the path's owner (`runuser -u caddy|svc-<c>`), never
  by root, which could follow a symlink the owner planted. They give it read
  on the edge access log's dir, with a default ACL so
  rolls inherit it. The site block writes the log `mode 0640`, because a 0600
  file would mask the entry. They also give it `--x` on the data dir and `r-X`
  on `data/logs`. The Postgres cluster and the sockets stay the run user's.
  The `--x` means a world-readable file under the data dir (0644 under the
  unit's default umask) is readable by path. That is app state, never a
  secret: credentials are systemd's, and the secrets store is 0600.
- **The database:** one sudoers line,
  `equin-inspect ALL=(svc-<c>) NOPASSWD: /usr/local/lib/equin/inspect-sql <c>`,
  checked by `visudo` before it lands. `inspect-sql`, run as the run user:
  - **It records the query.** It takes at most 64 KB of SQL (bigger is
    refused, measured on the bytes read, so every query is recorded whole) and journals it before
    anything else: an `sql` entry with the composition, the SQL's sha256,
    size and base64, and the run. If that write fails, the SQL does not run.
    The run is read from the process tree: the nearest ancestor that is
    `inspect-shell` run by the inspect account. Never from its env or argv,
    which the command chooses, so a query can name only its own session's
    run, or `none` (a detached process, a probe outside a session). It also
    records its cgroup (`INSPECT_SCOPE`): a detached process stays in its
    login's `session-<n>.scope`, so the tab pairs a `none` query with its
    session by scope. The entry is written as the run user, so the audit
    flags one the inspect account wrote itself (on that query, not on the
    command it joined).
    Limit: a session can relay queries for another one that writes into it
    (a FIFO it reads for its 120 s); they are recorded under the relaying
    session, whose own command shows the relay.
  - It finds psql in the running release's extraction and the socket in the
    unit's private `/tmp` (`/proc/<MainPID>/root/tmp/sgs-*`).
  - It re-asserts the role `equin_inspect` whenever its attributes, its
    settings (role-wide or `IN DATABASE`) or the database's `TEMP` grant
    differ from the expected ones. The role may `ALTER` its own settings, and
    those would persist. The expected role:
    - `pg_read_all_data`, which can read every table (the user's choice,
      PII included);
    - `default_transaction_read_only`;
    - `temp_file_limit` 64 MB, which only a superuser can raise, so it is a
      real bound;
    - a 30 s `statement_timeout` and `work_mem` 16 MB, which are defaults
      only: the SQL may `SET` them for its session;
    - `CONNECTION LIMIT 2`;
    - no `TEMP` on the database for `PUBLIC`.
  - It runs the SQL with `psql -c` as that role.
- **No backslash.** The release cluster is `trust`-authenticated, so a psql
  meta-command (`\c - <superuser>`) would reconnect as the superuser. Every
  meta-command starts with `\`, so any backslash is refused. `pg_hba` is
  untouched.
- **One query at a time per site.** A `flock` on a file in the data dir,
  which the account cannot write, serializes the calls. Before and after
  each one, the superuser terminates every `equin_inspect` backend. Once psql
  is gone, any backend left is a leftover, whatever the SQL renamed itself to
  or however it raised its timeouts.
- **What "read-only" still allows in the database.** SQL can turn off
  `default_transaction_read_only` for its session, but the role holds no
  write privilege on any table. What stays possible, within the 100 s and two
  connections:
  - `NOTIFY` on a channel;
  - taking an advisory lock;
  - holding a table's AccessShare lock, which delays a migration's DDL.
  The query's cost lands on the site's Postgres, not the account's slice.

**The self-test (step 11)** runs each probe as the account, in its slice,
through `systemd-run`, so it behaves exactly like an SSH session.
- **A positive control comes first**: a probe must run as the account, inside
  its slice. If it can't, the converge fails, because a probe that never ran
  would let every denial "hold".
- **Every denial must hold**, or the converge fails:
  - credentials, the env file, loopback and the network, systemd;
  - sudo as root, or anything else as the run user;
  - writing its scripts, its home or its key;
  - installing a cron job;
  - reaching loopback over IPv6. The IPv4 loopback check runs only when root
    can connect there first, so it is never a test that passes vacuously;
  - a `\c` reconnect, or a privileged or writable role;
  - **the query audit**: a marked `SELECT` run through `inspect-shell`, as an
    agent's would be, must leave an `sql` entry holding exactly that query
    and the session's own run id.
- **The grants only warn** when missing: the journal, the access log, and a
  `SELECT`.

## The key

Each server's inspect key is a **machine-scoped**, worktree-**readable**
secret (`deploy-inspect`, `INSPECT_KEY_NAMESPACE`). Unlike the deploy key
(instance-scoped and main-only: a worktree is never handed it), any checkout's
agent reads the same value; `./equin box` reads it as its own checkout. A worktree-minted key in an overlay
would be invisible to the other agents, and the next converge from main would
replace it on the box.

- **`ensureInspectPublicKey(serverId)`** (server) is converge's call. It mints
  the key on first use, and nothing else writes it.
- **`readInspectKey`** answers `set` or `missing`. `./equin box` refuses on
  `missing`, and the next deploy fixes that.

## The audit

The box is the record:
- `journalctl -t equin-inspect -o json`: one start and one end entry per
  command, and one `sql` entry per query `inspect-sql` ran, all of a session
  sharing its `INSPECT_RUN`. Entries from a box converged before the run id
  carry none and no queries (the Agent access tab says so on such a row);
- sshd's `Accepted publickey for equin-inspect`;
- sudo's line for every `inspect-sql`.

The account can add entries with `logger`, but it can't remove any. So the
record is complete, though it could contain fakes. A process the command detaches (`setsid`, `nohup`) outlives the 120 s limit
and the session. It stays in the slice, so it keeps no network and the CPU,
memory and task bounds, and its start is audited. Nothing records what it
does afterwards, except its queries (`inspect-sql` journals them under run `none`). One limit: journald
rate-limits per unit (a login's session scope included), and `logger` still
exits 0 when an entry is dropped. A burst could therefore lose entries, and a
command can cause one on purpose (logging past the burst limit from its own
session, then running its query): the query runs unrecorded. journald logs
"Suppressed N messages from session-N.scope", and sshd's and sudo's own
lines still show the sessions.

<!-- AUTOGENERATED:BEGIN — do not edit; regenerated by `./equin build` -->

## Plugin reference

- Description: Each server's inspect key (the agents' tier-1 credential, a machine-scoped secret): readInspectKey(serverId) answers set or missing; ensureInspectPublicKey(serverId) mints the pair on first use and answers its authorized_keys line — converge's call, the only writer.
- Server:
  - Uses:
    - `apps/deploy/servers.derivePublicKey`
    - `apps/deploy/servers.generateEd25519Keypair`
    - `infra/secrets.getSecret`
    - `infra/secrets.setSecret`
  - Exports (values):
    - `ensureInspectPublicKey`
    - `readInspectKey`
- Core:
  - Uses: `infra/secrets.defineSecretNamespace`
  - Exports (types): `ReleasePostgres`
  - Exports (values):
    - `BOX_ACCESS_LIB_DIR`
    - `encodeInspectRequest`
    - `INSPECT_ACCOUNT`
    - `INSPECT_DB_ROLE`
    - `INSPECT_EXIT_TRAILER`
    - `INSPECT_JOURNAL_ID`
    - `INSPECT_KEY_NAMESPACE`
    - `INSPECT_LIMITS`
    - `INSPECT_PHASES`
    - `INSPECT_SHELL_PATH`
    - `INSPECT_SQL_PATH`
    - `inspectAccessConvergeSh`
    - `inspectPolkitRule`
    - `inspectSelfTestSh`
    - `inspectShellScript`
    - `inspectSliceDropIn`
    - `inspectSqlScript`
    - `splitInspectStderr`
- Cross-plugin:
  - Uses tokens: `ui/tokens/shadow --shadow`
  - Imported by:
    - `apps/deploy/box-access/audit`
    - `framework/cli/box`
    - `framework/cli/deploy`
- Sub-plugins:
  - **`audit`** [exempt] — Agent access tab of a site's page: every command agents ran on the site's box as the read-only account equin-inspect, read back from the box's own journal with the inspect key when the tab opens and…

<!-- AUTOGENERATED:END -->
