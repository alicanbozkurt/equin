import type { ServerPluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { implement } from "@plugins/infra/plugins/endpoints/server";
import { reviewSortSample } from "../core";
import { writeReview } from "./internal/draw";
import {
  mailSortCheckStatusServed,
  mailSortSampleServed,
} from "./internal/served";

export {
  _mailSortCheckDraws,
  _mailSortCheckPool,
  _mailSortReviews,
} from "./internal/tables";
export {
  checkedReviews,
  endResort,
  failDraw,
  type DrawKey,
  listPool,
  mailAccountId,
  markPoolRead,
  openDraw,
  pickIfSettled,
  recordRead,
  runningResorts,
  type ResortedSample,
  sampleReviews,
  SortCheckRefusal,
  startDraw,
  startResort,
  unqueuedPool,
  unreadPool,
  writeResort,
} from "./internal/draw";

export default {
  description:
    "Mail sorting's hand check, server half: the mail_sort_reviews table (the sample — each message's sort as drawn and the user's answer: the right bundle, whether it needs them, whether its fact is exactly right; user data, kept in backups and forks), the draw's pool and progress (mail_sort_check_draws, mail_sort_check_pool), the mail-sorting-check.sample collection and mail-sorting-check.status value, and the review write (POST /api/mail/sorting-check/review).",
  httpRoutes: {
    [reviewSortSample.route]: implement(reviewSortSample, async ({ body }) => {
      if (!(await writeReview(body)))
        throw new Error(`no sampled message ${body.id}`);
      return {};
    }),
  },
  contributions: [
    ...mailSortSampleServed.declare,
    ...mailSortCheckStatusServed.declare,
  ],
} satisfies ServerPluginDefinition;
