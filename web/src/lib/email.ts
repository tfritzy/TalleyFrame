import { Resend } from "resend";
import { env, isDeployed } from "@/lib/env";

export interface Email {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export const sentEmails: Email[] = [];

const escape = (value: string): string =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const layout = (paragraphs: string[], action?: { label: string; url: string }): string => {
  const body = paragraphs.map((p) => `<p style="margin:0 0 16px">${escape(p)}</p>`).join("");
  const button = action
    ? `<p style="margin:24px 0"><a href="${escape(action.url)}" style="background:#1f2937;color:#ffffff;padding:10px 18px;border-radius:6px;text-decoration:none;display:inline-block">${escape(action.label)}</a></p><p style="margin:0 0 16px;color:#6b7280;font-size:13px">Or open this link: ${escape(action.url)}</p>`
    : "";
  return `<!doctype html><html><body style="margin:0;padding:24px;background:#f9fafb"><div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:8px;padding:28px;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.5;color:#111827"><p style="margin:0 0 20px;font-weight:600">Tallyframe</p>${body}${button}</div></body></html>`;
};

export const sendEmail = async (email: Email): Promise<void> => {
  const e = env();
  if (!e.RESEND_API_KEY) {
    if (isDeployed()) throw new Error("RESEND_API_KEY is not set");
    sentEmails.push(email);
    console.info(`[email] to=${email.to} subject=${email.subject}\n${email.text}`);
    return;
  }
  const resend = new Resend(e.RESEND_API_KEY);
  const { error } = await resend.emails.send({
    from: e.EMAIL_FROM,
    to: email.to,
    subject: email.subject,
    text: email.text,
    html: email.html,
  });
  if (error) throw new Error(`Email failed: ${error.message}`);
};

export const sendVerificationEmail = async (to: string, url: string): Promise<void> => {
  const lines = ["Confirm your email address to finish setting up your Tallyframe account.", "The link works for 24 hours."];
  await sendEmail({
    to,
    subject: "Confirm your email for Tallyframe",
    text: `${lines.join("\n\n")}\n\n${url}\n`,
    html: layout(lines, { label: "Confirm email", url }),
  });
};

export const sendSignInCodeEmail = async (to: string, code: string): Promise<void> => {
  const lines = [`Your Tallyframe sign-in code is ${code}.`, "Enter it on the page where you asked for it. It works for 10 minutes. If you didn't ask for it, you can ignore this email."];
  await sendEmail({
    to,
    subject: `${code} is your Tallyframe code`,
    text: `${lines.join("\n\n")}\n`,
    html: layout(lines),
  });
};

export const sendPasswordResetEmail = async (to: string, url: string): Promise<void> => {
  const lines = [
    "Someone asked to reset the password for your Tallyframe account.",
    "If it was you, choose a new password with the link below. It works for one hour. If it wasn't you, you can ignore this email.",
  ];
  await sendEmail({
    to,
    subject: "Reset your Tallyframe password",
    text: `${lines.join("\n\n")}\n\n${url}\n`,
    html: layout(lines, { label: "Choose a new password", url }),
  });
};

export interface CountReadyEmail {
  name: string;
  url: string;
  needsVerification: boolean;
  headline: string;
  caption: string;
  directions: { arrow: string; color: string; value: number }[];
  rows: { label: string; value: string }[];
  note: string;
}

const cell = (content: string, style = ""): string => `<td style="padding:0;${style}">${content}</td>`;

export const countReadyEmail = (c: CountReadyEmail): Email => {
  const action = c.needsVerification ? "Confirm your email and open the report" : "Open the report";
  const directions = c.directions.length
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 20px"><tr>${c.directions
        .map((d) =>
          cell(
            `<span style="color:${d.color};font-size:22px;font-weight:700">${escape(d.arrow)}</span> <span style="font-size:22px;font-weight:600;font-variant-numeric:tabular-nums">${d.value.toLocaleString("en-US")}</span>`,
            "padding-right:28px",
          ),
        )
        .join("")}</tr></table>`
    : "";
  const rows = c.rows.length
    ? `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin:0 0 24px;border-top:1px solid #e5e7eb">${c.rows
        .map(
          (r) =>
            `<tr>${cell(escape(r.label), "padding:10px 0;border-bottom:1px solid #e5e7eb;color:#374151")}${cell(escape(r.value), "padding:10px 0;border-bottom:1px solid #e5e7eb;text-align:right;font-weight:600;font-variant-numeric:tabular-nums")}</tr>`,
        )
        .join("")}</table>`
    : "";
  const verify = c.needsVerification
    ? `<p style="margin:0 0 16px;color:#374151">Confirm your email address to open the report. The button works for 7 days.</p>`
    : "";
  const html = `<!doctype html><html><head><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"></head><body style="margin:0;padding:24px 12px;background:#f3f4f6"><div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:12px;padding:28px 28px 24px;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.5;color:#111827"><p style="margin:0 0 24px;font-size:13px;font-weight:600;color:#6b7280;letter-spacing:.02em">TALLYFRAME</p><p style="margin:0 0 4px;font-size:14px;color:#6b7280">${escape(c.name)}</p><p style="margin:0;font-size:48px;line-height:1.1;font-weight:700;font-variant-numeric:tabular-nums">${escape(c.headline)}</p><p style="margin:4px 0 20px;font-size:17px;color:#111827">${escape(c.caption)}</p>${directions}${rows}${verify}<p style="margin:0 0 24px"><a href="${escape(c.url)}" style="background:#111827;color:#ffffff;padding:12px 20px;border-radius:8px;text-decoration:none;display:inline-block;font-weight:600">${escape(action)}</a></p><p style="margin:0;font-size:13px;color:#6b7280">${escape(c.note)}</p></div></body></html>`;
  const textLines = [
    `${c.name}: ${c.headline} ${c.caption}`,
    c.directions.map((d) => `${d.arrow} ${d.value}`).join("   "),
    ...c.rows.map((r) => `${r.label}: ${r.value}`),
    c.needsVerification ? "Confirm your email address to open the report. The link works for 7 days." : "",
    `${action}: ${c.url}`,
    c.note,
  ].filter(Boolean);
  return { to: "", subject: `${c.name}: ${c.headline} ${c.caption}`, text: `${textLines.join("\n\n")}\n`, html };
};

export const sendCountFinishedEmail = async (to: string, content: CountReadyEmail): Promise<void> => {
  await sendEmail({ ...countReadyEmail(content), to });
};

export const sendCountFailedEmail = async (
  to: string,
  name: string,
  url: string,
  reason: string,
  refund: "minutes" | "payment" | "none",
): Promise<void> => {
  const refundLine =
    refund === "payment"
      ? "Your payment has been refunded. It can take 5 to 10 days to show on your statement."
      : refund === "minutes"
        ? "The free time it would have used is back in your account."
        : "";
  const lines = [`We couldn't finish your count "${name}".`, reason, refundLine].filter(Boolean);
  await sendEmail({
    to,
    subject: `Your count didn't finish: ${name}`,
    text: `${lines.join("\n\n")}\n\n${url}\n`,
    html: layout(lines, { label: "Open the count", url }),
  });
};
