import {
  serveCollection,
  serveValue,
} from "@plugins/network/plugins/live/server";
import { _mailMessageSorts } from "@plugins/apps/plugins/mail/plugins/sorting/server";
import { mailSortCheckStatus, mailSortSample } from "../../core";
import { checkStatus } from "./draw";
import {
  _mailSortCheckDraws,
  _mailSortCheckPool,
  _mailSortReviews,
} from "./tables";

/** The sample, whole (at most a pool's worth), kept fresh by the change feed. */
export const mailSortSampleServed = serveCollection(mailSortSample, {
  from: _mailSortReviews,
});

/** Where the sample stands: re-read on every write to the draw, its pool or the sorts. */
export const mailSortCheckStatusServed = serveValue(mailSortCheckStatus, {
  source: "db",
  reads: {
    tables: [_mailSortCheckDraws, _mailSortCheckPool, _mailMessageSorts],
    reason:
      "the draw's progress: its pool read, and how many of the pool's messages are sorted",
  },
  loader: checkStatus,
});
