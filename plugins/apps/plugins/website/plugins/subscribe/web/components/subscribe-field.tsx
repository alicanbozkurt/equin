import { useEffect, useRef, useState } from "react";
import { currentRoutePath } from "@plugins/primitives/plugins/pane/web";
import { focusElement } from "@plugins/primitives/plugins/dom/plugins/scroll-reveal/web";
import { Center } from "@plugins/primitives/plugins/css/plugins/center/web";
import { fillClasses } from "@plugins/primitives/plugins/css/plugins/fill/web";
import { rigidClass } from "@plugins/primitives/plugins/css/plugins/rigid/web";
import {
  insetClass,
  Stack,
} from "@plugins/primitives/plugins/css/plugins/spacing/web";
import {
  Text,
  textVariantClass,
} from "@plugins/primitives/plugins/css/plugins/text/web";
import {
  Button,
  ControlSizeProvider,
  Input,
  cn,
} from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { transient } from "@plugins/primitives/plugins/kept-state/core";
import {
  EndpointError,
  getEndpointErrorMessage,
} from "@plugins/infra/plugins/endpoints/web";
import { track } from "@plugins/apps/plugins/deploy/plugins/analytics/plugins/collect/web";
import { useSubscribe } from "@plugins/apps/plugins/deploy/plugins/site-subscribers/plugins/intake/web";
import { retryWaitText } from "@plugins/apps/plugins/deploy/plugins/visitor-guard/core";
import { symbol } from "@plugins/ui/plugins/icons/core";
import { Icon } from "@plugins/ui/plugins/icons/web";
import {
  FIELD,
  canSubscribe,
  phaseAfter,
  subscribeBody,
  type SubscribePhase,
} from "../internal/draft";

const checkIcon = symbol("check");

/**
 * Where a field sits, which is also the `source` the server stores and the
 * analytics event's name (`footer_subscribe`, `home_subscribe`): the footer of
 * every page, or under the homepage's Try it.
 */
export type SubscribeFieldSource = "footer" | "home";

/**
 * One address and Subscribe — the site's product-updates signup. One rounded
 * field, 40px tall (the footer's GitHub / Discord rings), its button drawn
 * quiet (`outline`: the panel fill and hairline, never the site's white call
 * to action) so the field never outweighs what it sits beside. Subscribe is
 * offered only for an address the server takes; Enter submits through it, so
 * both pend it.
 *
 * Subscribing is one step, no confirmation email: the field turns into
 * "Thanks for subscribing, <address>!" with Use another address, which brings
 * the empty field back and focuses it. A rate limit or a failed request is
 * said inline under the field, the typed address kept.
 *
 * Abuse signals, as the contact form: a hidden `website` honeypot and the
 * time since the field showed (`elapsedMs`).
 *
 * In the footer it is 280px wide (the confirmation takes the width it needs,
 * on two lines) and on a phone takes its own full-width line; under Try it it
 * fills the band's short column, its confirmation centred.
 */
export function SubscribeField({ source }: { source: SubscribeFieldSource }) {
  const subscribe = useSubscribe();
  const footer = source === "footer";
  const [email, setEmail] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [phase, setPhase] = useState<SubscribePhase>(FIELD);
  /** When the field showed (or came back) — the server's pace check reads it. */
  const shownAt = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);
  /** Use another address asked for the field: focus it once it is back. */
  const refocus = useRef(false);

  useEffect(() => {
    shownAt.current = performance.now();
  }, []);

  useEffect(() => {
    if (phase.kind === "field" && refocus.current) {
      refocus.current = false;
      focusElement(inputRef.current, { reveal: false });
    }
  }, [phase.kind]);

  // Returned to `Button`, which pends while it runs. The click's own
  // timestamp (the clock `performance.now()` reads): Enter clicks the submit
  // button too, so every signup has one.
  const send = async (e: { timeStamp: number }) => {
    const body = subscribeBody({
      email,
      source,
      honeypot,
      elapsedMs: e.timeStamp - shownAt.current,
      // `location.host`: the gateway rewrites the Host header the server sees.
      where: { host: window.location.host, page: currentRoutePath() },
    });
    try {
      const response = await subscribe(body);
      setPhase(phaseAfter(response, body.email));
      if (response.kind === "subscribed") {
        track(`${source}_subscribe`);
        setEmail("");
        setHoneypot("");
      }
    } catch (err) {
      // No answer (offline) or a refusal: said inline, the address kept.
      if (!(err instanceof EndpointError || err instanceof TypeError))
        throw err;
      setPhase({
        kind: "field",
        notice: {
          kind: "error",
          message:
            err instanceof TypeError
              ? "Couldn't subscribe — check your connection and try again."
              : `Couldn't subscribe (${getEndpointErrorMessage(err)}). Try again in a moment.`,
        },
      });
    }
  };

  const another = () => {
    shownAt.current = performance.now();
    refocus.current = true;
    setPhase(FIELD);
  };

  if (phase.kind === "subscribed") {
    return <Thanks email={phase.email} footer={footer} onAnother={another} />;
  }

  const notice = phase.notice;
  return (
    <Stack gap="xs" className={cn(footer ? "w-70 max-md:w-full" : "w-full")}>
      <ControlSizeProvider size="xs">
        <Stack
          as="form"
          direction="row"
          align="center"
          gap="2xs"
          onSubmit={(e: { preventDefault: () => void }) => e.preventDefault()}
          className={cn(
            insetClass({ pad: "xs" }),
            "border-border bg-foreground/3 focus-within:border-primary/60 h-10 rounded-full border transition-colors",
          )}
        >
          <Input
            bare
            ref={inputRef}
            keep={transient("one address, typed in a moment")}
            type="email"
            name="email"
            autoComplete="email"
            placeholder="you@example.com"
            aria-label="Your email, for product updates and news"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={cn(
              fillClasses("x"),
              insetClass({ l: "md", r: "2xs" }),
              textVariantClass("caption"),
              "text-foreground placeholder:text-faint-foreground bg-transparent outline-none",
            )}
          />
          {/* The honeypot: invisible, unreachable by keyboard, hidden from
              assistive tech. Only a bot filling every input finds it. */}
          <div aria-hidden className="sr-only">
            <Input
              bare
              keep={transient("honeypot: only a bot fills it")}
              type="text"
              name="website"
              tabIndex={-1}
              autoComplete="off"
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
            />
          </div>
          <Button
            type="submit"
            variant="outline"
            shape="pill"
            className="h-full font-semibold"
            disabled={!canSubscribe(email)}
            onClick={send}
          >
            Subscribe
          </Button>
        </Stack>
      </ControlSizeProvider>
      {notice && (
        <Text
          as="p"
          variant="caption"
          tone={notice.kind === "error" ? "destructive" : "muted"}
          role="alert"
          className={footer ? undefined : "text-center"}
        >
          {notice.kind === "rate-limited"
            ? `That's several signups in a short while. Please try again in ${retryWaitText(notice.retryAfterS)}.`
            : notice.message}
        </Text>
      )}
    </Stack>
  );
}

/**
 * The field once it took an address: the check, the address it went to, and
 * Use another address under it. In the footer it stands as tall as the field
 * it replaced, on two lines that never wrap further; under Try it, centred.
 */
function Thanks({
  email,
  footer,
  onAnother,
}: {
  email: string;
  footer: boolean;
  onAnother: () => void;
}) {
  return (
    <Stack
      direction="row"
      gap="sm"
      align="center"
      justify={footer ? undefined : "center"}
      role="status"
      className={cn(footer ? "h-10 max-md:w-full" : "w-full")}
    >
      <Center
        as="span"
        className={cn(
          rigidClass(),
          "bg-success/12 text-success size-5.5 rounded-full",
        )}
      >
        <Icon icon={checkIcon} className="size-3.5" />
      </Center>
      <Stack gap="none" align="start">
        <Text
          as="p"
          variant="caption"
          tone="muted"
          className={footer ? "whitespace-nowrap" : undefined}
        >
          Thanks for subscribing,{" "}
          <b className="text-foreground font-medium">{email}</b>!
        </Text>
        <Button
          type="button"
          variant="link"
          aspect="inline"
          className="text-faint-foreground decoration-foreground/20 hover:text-foreground underline underline-offset-[3px]"
          onClick={onAnother}
        >
          <Text variant="caption">Use another address</Text>
        </Button>
      </Stack>
    </Stack>
  );
}
