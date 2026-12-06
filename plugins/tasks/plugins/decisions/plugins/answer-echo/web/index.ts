import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { ActiveData } from "@plugins/active-data/web";
import {
  DecisionAnswerBlock,
  DecisionAnswerEcho,
} from "./components/decision-answer-echo";

export default {
  description:
    "Draws the user's answers as the agent received them: <decision-answer … pick> and <decision-question …> in a delivered answers turn (decisions' machine writes them) become one card each — the decision's label and live question, the pick and its option, the note as a user turn draws it — instead of raw tags.",
  contributions: [
    ActiveData.Tag({
      display: "block",
      tag: "decision-answer",
      component: DecisionAnswerBlock,
      echo: DecisionAnswerEcho,
    }),
    ActiveData.Tag({
      display: "block",
      tag: "decision-question",
      component: DecisionAnswerBlock,
      echo: DecisionAnswerEcho,
    }),
  ],
} satisfies PluginDefinition;
