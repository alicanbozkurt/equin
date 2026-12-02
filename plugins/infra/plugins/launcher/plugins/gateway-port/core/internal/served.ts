import {
  envName,
  readEnv,
} from "@plugins/infra/plugins/launcher/plugins/env-names/core";

/**
 * The port of the gateway this process runs under — what a backend, central,
 * a deploy run or a `./equin run` script dials to reach its own gateway
 * (`gatewayOriginFor`).
 *
 * Read from `EQUIN_GATEWAY_PORT` (key `GATEWAY_PORT`), which every starter of
 * such a process sets from the port's authority: the gateway from its own
 * `-listen` for every child (gateway/env.go) — the account's port on a desktop,
 * RELEASE.json's on a deployed box — and, from the account's port record
 * (`gatewayPortSync`), `./equin run` for the script it runs and `runExec` for
 * an exec-mode command.
 *
 * Unset is a process nobody started that way (a test, a bare CLI command): it
 * throws, naming the readers that know the port from outside a gateway. It
 * once answered 9000 here, the port every gateway listened on before the
 * per-account port — so a script run on an account that had moved to 8700
 * dialled a port nobody listened on and reported "auth central is unreachable"
 * (a `./equin run` script calling `getGmailToken`, 2026-12-02).
 */
export function servedGatewayPort(): number {
  const raw = readEnv("GATEWAY_PORT");
  if (raw === undefined) {
    throw new Error(
      `[gateway-port] ${envName("GATEWAY_PORT")} is not set: this process was not started by a gateway, by \`./equin run\` nor through \`runExec\`, so it does not know which gateway it runs under. ` +
        "Run the script with `./equin run <file>`, or read the account's port from outside a gateway: `gatewayPortSync()` (gateway-port/data-dirs) or `resolveGatewayPort()` (gateway-port/machine). A test passes the port it means.",
    );
  }
  const port = Number(raw);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(
      `[gateway-port] ${envName("GATEWAY_PORT")} is ${JSON.stringify(raw)}, not a port. Its starter (the gateway, from its own -listen; \`./equin run\`, from the port record) sets it.`,
    );
  }
  return port;
}

/**
 * The port a page talks to its gateway on: its own. A page is always served by
 * the gateway it talks to, so its location is the authority — an empty port
 * is the scheme's default, never a constant stood in for it.
 */
export function pagePort(loc: { port: string; protocol: string }): number {
  if (loc.port !== "") return Number(loc.port);
  return loc.protocol === "https:" ? 443 : 80;
}
