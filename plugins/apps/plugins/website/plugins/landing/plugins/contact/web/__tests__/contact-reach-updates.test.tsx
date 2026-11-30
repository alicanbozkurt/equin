import { afterEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import {
  fakeFetchEndpoint,
  withTransport,
  type FetchEndpointCall,
} from "@plugins/infra/plugins/endpoints/web/testing";
import { ContactReach } from "../components/contact-reach";

const track = vi.hoisted(() => vi.fn());
vi.mock(
  "@plugins/apps/plugins/deploy/plugins/analytics/plugins/collect/web",
  async (importOriginal) => ({
    ...(await importOriginal<object>()),
    track,
  }),
);

afterEach(cleanup);

/** The message lands; the signup answers `subscribe`. */
function site(subscribe: (call: FetchEndpointCall) => unknown) {
  return fakeFetchEndpoint((call) =>
    call.route === "POST /api/site-messages"
      ? { kind: "sent" }
      : subscribe(call),
  );
}

async function sendMessage(tick: boolean) {
  fireEvent.click(screen.getByRole("button", { name: /get in touch/i }));
  fireEvent.change(screen.getByRole("textbox", { name: "Message" }), {
    target: { value: "Hello there" },
  });
  fireEvent.change(screen.getByRole("textbox", { name: "Your email" }), {
    target: { value: "ada@example.com" },
  });
  if (tick)
    fireEvent.click(
      screen.getByRole("checkbox", {
        name: "Send me product updates and news",
      }),
    );
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: /^send/i }));
  });
}

describe("the contact form's product-updates box", () => {
  it("ticked: subscribes the reply address after the message lands, and says so", async () => {
    const fake = site(() => ({ kind: "subscribed" }));
    render(<ContactReach />, { wrapper: withTransport(fake) });
    await sendMessage(true);

    expect(fake.calls.map((c) => c.route)).toEqual([
      "POST /api/site-messages",
      "POST /api/site-subscribers",
    ]);
    expect(fake.calls[1]!.body).toMatchObject({
      email: "ada@example.com",
      source: "contact",
    });
    expect(screen.getByText(/Message sent/)).toBeTruthy();
    expect(
      screen.getByText(/You're also subscribed to product updates and news/),
    ).toBeTruthy();
    expect(track).toHaveBeenCalledWith("contact_subscribe");
  });

  it("unticked: sends the message alone", async () => {
    const fake = site(() => {
      throw new Error("no signup was asked for");
    });
    render(<ContactReach />, { wrapper: withTransport(fake) });
    await sendMessage(false);

    expect(fake.calls.map((c) => c.route)).toEqual(["POST /api/site-messages"]);
    expect(screen.queryByText(/also subscribed/)).toBeNull();
  });

  it("a signup that fails is said inline; the message was still sent", async () => {
    const fake = site(() => ({ kind: "rate-limited", retryAfterS: 60 }));
    render(<ContactReach />, { wrapper: withTransport(fake) });
    await sendMessage(true);

    expect(screen.getByText(/Message sent/)).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain(
      "Your message was sent",
    );
    expect(screen.queryByText(/also subscribed/)).toBeNull();
  });
});
