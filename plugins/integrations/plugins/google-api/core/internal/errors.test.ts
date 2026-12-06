import { describe, expect, test } from "bun:test";
import { readGoogleApiError } from "./errors";

const PEOPLE_MESSAGE =
  "People API has not been used in project 557239862955 before or it is disabled. Enable it by visiting https://console.developers.google.com/apis/api/people.googleapis.com/overview?project=557239862955 then retry. If you enabled this API recently, wait a few minutes for the action to propagate to our systems and retry.";

/** The body People answered on main (report-1796590065-w66h7m), both forms. */
const SERVICE_DISABLED_BODY = JSON.stringify({
  error: {
    code: 403,
    message: PEOPLE_MESSAGE,
    status: "PERMISSION_DENIED",
    details: [
      {
        "@type": "type.googleapis.com/google.rpc.ErrorInfo",
        reason: "SERVICE_DISABLED",
        domain: "googleapis.com",
        metadata: {
          service: "people.googleapis.com",
          consumer: "projects/557239862955",
          activationUrl:
            "https://console.developers.google.com/apis/api/people.googleapis.com/overview?project=557239862955",
          serviceTitle: "People API",
          containerInfo: "557239862955",
        },
      },
    ],
    errors: [
      {
        message: PEOPLE_MESSAGE,
        domain: "usageLimits",
        reason: "accessNotConfigured",
      },
    ],
  },
});

describe("readGoogleApiError", () => {
  test("a SERVICE_DISABLED refusal names the service and its activation link", () => {
    const r = readGoogleApiError(403, SERVICE_DISABLED_BODY);
    expect(r.reason).toBe("accessNotConfigured");
    expect(r.serviceDisabled).toEqual({
      service: "people.googleapis.com",
      title: "People API",
      project: "557239862955",
      activationUrl:
        "https://console.developers.google.com/apis/api/people.googleapis.com/overview?project=557239862955",
    });
  });

  test("the legacy accessNotConfigured form alone is read from its message", () => {
    const body = JSON.stringify({
      error: {
        code: 403,
        message: PEOPLE_MESSAGE,
        errors: [{ reason: "accessNotConfigured", domain: "usageLimits" }],
      },
    });
    const r = readGoogleApiError(403, body);
    expect(r.serviceDisabled).toEqual({
      service: "people.googleapis.com",
      title: "people.googleapis.com",
      project: "557239862955",
      activationUrl:
        "https://console.developers.google.com/apis/api/people.googleapis.com/overview?project=557239862955",
    });
  });

  test("a disabled refusal that names no service stays an ordinary refusal", () => {
    const body = JSON.stringify({
      error: {
        message: "disabled",
        errors: [{ reason: "accessNotConfigured" }],
      },
    });
    const r = readGoogleApiError(403, body);
    expect(r.reason).toBe("accessNotConfigured");
    expect(r.serviceDisabled).toBeNull();
  });

  test("a rate refusal is not a disabled service; the legacy reason wins", () => {
    const body = JSON.stringify({
      error: {
        code: 403,
        message: "Quota exceeded",
        status: "PERMISSION_DENIED",
        errors: [{ reason: "userRateLimitExceeded" }],
        details: [{ reason: "RATE_LIMIT_EXCEEDED" }],
      },
    });
    const r = readGoogleApiError(403, body);
    expect(r.reason).toBe("userRateLimitExceeded");
    expect(r.serviceDisabled).toBeNull();
  });

  test("the canonical status stands in when no reason is given", () => {
    const r = readGoogleApiError(
      404,
      JSON.stringify({ error: { message: "nope", status: "NOT_FOUND" } }),
    );
    expect(r).toEqual({
      status: 404,
      reason: "NOT_FOUND",
      message: "nope",
      serviceDisabled: null,
    });
  });

  test("a body that is not Google's envelope is summarised", () => {
    expect(
      readGoogleApiError(502, "<html><title>Bad Gateway</title></html>")
        .message,
    ).toBe('an HTML page ("Bad Gateway") instead of an API answer');
    expect(readGoogleApiError(500, "").message).toBe("no body");
  });
});

test("a detail whose metadata is not strings leaves the envelope readable", () => {
  const r = readGoogleApiError(
    429,
    JSON.stringify({
      error: {
        message: "slow down",
        details: [
          { "@type": "x.QuotaFailure", metadata: { limit: 5 } },
          { reason: "RATE_LIMIT_EXCEEDED" },
        ],
      },
    }),
  );
  expect(r.reason).toBe("RATE_LIMIT_EXCEEDED");
});
