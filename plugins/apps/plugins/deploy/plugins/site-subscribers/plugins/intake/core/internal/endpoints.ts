import { defineEndpoint } from "@plugins/infra/plugins/endpoints/core";
import { SubscribeBodySchema, SubscribeResponseSchema } from "./subscribe";

/** Public: a signup field posts one address. */
export const subscribeEndpoint = defineEndpoint({
  route: "POST /api/site-subscribers",
  body: SubscribeBodySchema,
  response: SubscribeResponseSchema,
  access: {
    public:
      "a deployed site's visitors subscribe to its updates from the footer, the homepage or the contact form — anonymous by design, limited by the body cap, rate limit and spam rules, and it never says whether an address was already on the list",
  },
});
