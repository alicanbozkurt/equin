import { sql, type SQL, type SQLWrapper } from "drizzle-orm";
import {
  aggregate,
  childrenJoin,
  type AggregateRef,
  type ColumnRef,
} from "@plugins/network/plugins/live/plugins/query-resource/core";
import { materializeJoin } from "@plugins/network/plugins/live/plugins/query-resource/server";
import { _decisionExchangeFacts } from "./rollup-table";
import { _decisionExchanges, _decisions } from "./tables";

// A decision's thread, as the facts every surface derives from: stored per
// decision (`decision_exchange_facts`, a `materializeJoin` of the exchanges by
// `decision_id`), so the `decisions.list` window filters, sorts and groups by
// the derived `tab` like a column, and an exchange write reaches the window
// as a write to its decision's side row — only when a fact moved.

const count = (expression: SQL) =>
  aggregate(expression, {
    decoder: Number,
    sqlType: "integer",
    notNull: true,
    ifNone: sql`0`,
  });

export const decisionExchangeFacts = materializeJoin(
  childrenJoin({
    alias: "facts",
    table: _decisionExchanges,
    fk: _decisionExchanges.decisionId,
    aggregates: (c) => ({
      pendingQuestions: count(
        sql`(count(*) FILTER (WHERE ${c.facts.kind} = 'question' AND ${c.facts.agentText} IS NULL))::int`,
      ),
      unconsumedAnswers: count(
        sql`(count(*) FILTER (WHERE ${c.facts.kind} = 'answer' AND ${c.facts.consumedAt} IS NULL))::int`,
      ),
      latestAgentAt: aggregate(sql`max(${c.facts.agentAt})`, {
        decoder: _decisionExchangeFacts.latestAgentAt,
        sqlType: "timestamp with time zone",
      }),
      // The user's latest answer of any kind: a pick, a note, a kept one.
      latestUserAt: aggregate(
        sql`max(${c.facts.createdAt}) FILTER (WHERE ${c.facts.kind} <> 'update')`,
        {
          decoder: _decisionExchangeFacts.latestUserAt,
          sqlType: "timestamp with time zone",
        },
      ),
    }),
  }),
  { host: _decisions, table: _decisionExchangeFacts },
);

/** A value `sql` interpolates: a column, a fragment, or a compile's column or aggregate ref. */
type SqlOperand =
  SQLWrapper | ColumnRef | AggregateRef<string, string, unknown>;

/**
 * The inbox tab (`DECISION_TABS`, core) of a decision in `state`, last handed
 * back to the user at `handedBackAt`, whose thread's latest answer of the
 * user's is `latestUserAt` — the ONE definition: the live window's `tab` and
 * `list_decisions` both render it.
 *
 * Answered is derived from what the user and the agent did, never set: any
 * answer (a pick, a note, a kept one) after the agent's latest hand-back
 * (`update_decision({ handBack: true })`, or a reopen) reads Answered until
 * the agent hands it back again or closes it. An `other` decision is the
 * agent's to hold (its own word, "Watching"), so it sits there too.
 */
export function decisionTabSql(
  state: SqlOperand,
  handedBackAt: SqlOperand,
  facts: { latestUserAt: SqlOperand },
): SQL {
  return sql`(CASE
    WHEN ${state} = 'closed' THEN 'closed'
    WHEN ${state} = 'other'
      OR (${facts.latestUserAt} IS NOT NULL
          AND (${handedBackAt} IS NULL OR ${facts.latestUserAt} > ${handedBackAt})) THEN 'answered'
    WHEN ${state} = 'fyi' THEN 'fyi'
    ELSE 'needs' END)`;
}

/** Whether the user has something new to read on a decision: never opened, or the agent wrote in its thread since. */
export function decisionIsNewSql(
  seenAt: SqlOperand,
  latestAgentAt: SqlOperand,
): SQL {
  return sql`(${seenAt} IS NULL OR (${latestAgentAt} IS NOT NULL AND ${latestAgentAt} > ${seenAt}))`;
}
