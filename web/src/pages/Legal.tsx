import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useApp } from "../lib/app-state";
import { formatMoney } from "../lib/format";
import { useTitle } from "../lib/hooks";

const CONTACT = import.meta.env.VITE_CONTACT_EMAIL ?? "";
const UPDATED = "December 15, 2026";

const Contact = () =>
  CONTACT ? (
    <>
      email <a href={`mailto:${CONTACT}`}>{CONTACT}</a>
    </>
  ) : (
    <>reply to any email you've received from Tallyframe</>
  );

const LegalPage = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="container page container-narrow">
    <article className="prose">
      <h1>{title}</h1>
      <p className="subtle small">Last updated {UPDATED}</p>
      {children}
    </article>
  </div>
);

export const Terms = () => {
  useTitle("Terms of service");
  const { config } = useApp();
  const ppvMin = config ? formatMoney(config.pay_per_video.minimum_cents) : null;
  return (
    <LegalPage title="Terms of service">
      <p>
        These terms cover your use of Tallyframe, a service that detects, tracks and counts objects in videos and live streams. By
        creating an account, paying for a count or using the API, you agree to them.
      </p>

      <h2>Your account</h2>
      <p>
        You sign in with a link sent to your email address. Keep access to that address secure, and keep your API keys private. You're
        responsible for activity on your account and keys. You must be old enough to form a binding contract where you live.
      </p>

      <h2>Your videos and results</h2>
      <p>
        You keep all rights to the videos you upload and the results we produce from them. You give us permission to store, process and
        display them only to provide the service to you. We don't use your videos to train models, and we don't sell or share them.
      </p>
      <p>
        You're responsible for having the right to upload and analyse each video and stream, including any notice or consent the law
        requires for recording people in that place.
      </p>

      <h2>Acceptable use</h2>
      <p>Don't use Tallyframe to:</p>
      <ul>
        <li>identify, track or monitor specific individuals without a lawful basis</li>
        <li>process video you don't have the right to use</li>
        <li>break the law, infringe others' rights, or harm or harass anyone</li>
        <li>overload, probe or get around the limits or security of the service</li>
        <li>resell the service without our written permission</li>
      </ul>
      <p>We may suspend accounts or stop counts that break these rules.</p>

      <h2>Plans, payments and refunds</h2>
      <p>
        Paid plans are billed monthly in advance through Stripe and renew until you cancel. You can cancel at any time from your account,
        and your plan stays active until the end of the period you've paid for. Plan minutes reset each period and don't roll over.
        Extra minutes you buy stay on your account while you're on a paid plan.
      </p>
      <p>
        One-video payments are charged before processing{ppvMin ? `, with a ${ppvMin} minimum` : ""}. If processing fails, we refund
        the payment automatically. If a plan count fails, its minutes are returned. Otherwise, payments aren't refundable except where
        the law requires.
      </p>
      <p>The price and minutes for each count are shown before it starts. Prices may change with notice before your next renewal.</p>

      <h2>Accuracy</h2>
      <p>
        Counts are produced by machine learning models and can be wrong, for example with poor lighting, crowded scenes or unusual
        objects. Check results against the video before relying on them for safety, legal, financial or other important decisions.
      </p>

      <h2>Retention</h2>
      <p>
        Videos and results are deleted automatically after the retention period for your plan, shown on the{" "}
        <Link to="/pricing">pricing page</Link>. You can delete a count, or your whole account, at any time.
      </p>

      <h2>Availability and changes</h2>
      <p>
        We work to keep Tallyframe available but can't promise it will be uninterrupted or error free. We may change or discontinue
        features. If we make a material change to these terms, we'll tell you by email or in the app before it takes effect.
      </p>

      <h2>Disclaimers and liability</h2>
      <p>
        The service is provided "as is" without warranties of any kind, to the extent the law allows. To the extent the law allows,
        we're not liable for indirect or consequential losses, and our total liability for any claim is limited to the amount you paid
        us in the 12 months before the claim.
      </p>

      <h2>Ending your use</h2>
      <p>
        You can stop using Tallyframe and delete your account at any time. We may close accounts that break these terms. When an account
        is closed, its videos and results are deleted.
      </p>

      <h2>Open source</h2>
      <p>
        Tallyframe's source code is available under the GNU Affero General Public License version 3. That license covers the code, not
        your use of this hosted service, which these terms cover.
      </p>

      <h2>Contact</h2>
      <p>
        For questions about these terms, <Contact />.
      </p>
    </LegalPage>
  );
};

export const Privacy = () => {
  useTitle("Privacy policy");
  return (
    <LegalPage title="Privacy policy">
      <p>This policy explains what Tallyframe collects, why, and what you can do about it.</p>

      <h2>What we collect</h2>
      <ul>
        <li>
          <strong>Your email address</strong>, to sign you in, send results links and send service and billing messages.
        </li>
        <li>
          <strong>Videos and stream recordings</strong> you give us, and the results we produce from them: object positions, counts,
          and the lines and zones you draw.
        </li>
        <li>
          <strong>Billing details</strong>. Payments are handled by Stripe. We never see or store your full card number. We keep a
          record of what you bought.
        </li>
        <li>
          <strong>Usage and technical data</strong>, such as minutes used, API key activity and request logs with IP addresses, to run
          the service, enforce limits and prevent abuse.
        </li>
      </ul>

      <h2>How we use it</h2>
      <p>
        Only to provide and secure the service, handle billing, and contact you about your account. We don't sell personal data, we
        don't show ads, and we don't use your videos to train models.
      </p>

      <h2>Cookies</h2>
      <p>
        We use one cookie to keep you signed in. We don't use advertising or analytics cookies. Your browser also stores small settings
        for the app, such as access to results you've paid for.
      </p>

      <h2>Who processes data for us</h2>
      <p>We use these providers to run Tallyframe. Each only gets the data it needs:</p>
      <ul>
        <li>Cloudflare, for hosting the website and storing videos and results</li>
        <li>Railway, for running our servers and database</li>
        <li>Modal, for processing videos</li>
        <li>Stripe, for payments</li>
        <li>Resend, for sending email</li>
      </ul>
      <p>These providers may process data in the United States and other countries.</p>

      <h2>How long we keep it</h2>
      <p>
        Videos and results are deleted automatically after your plan's retention period, between 7 and 90 days. Uploads that are never
        counted are deleted after 24 hours. Your account details are kept until you delete your account. Payment records are kept as
        long as the law requires.
      </p>

      <h2>Your choices and rights</h2>
      <p>
        You can delete any count, or your whole account, from the app. Deleting your account removes your videos, results and API keys
        and cancels your subscription. Depending on where you live, you may also have the right to access, correct, export or object to
        the use of your personal data. To ask, <Contact />.
      </p>

      <h2>People in your videos</h2>
      <p>
        Videos you upload may show other people. We process them only to produce your results, and we don't attempt to identify anyone.
        You're responsible for having a lawful basis to record and analyse the video.
      </p>

      <h2>Changes</h2>
      <p>If we make a material change to this policy, we'll tell you by email or in the app before it takes effect.</p>
    </LegalPage>
  );
};

export const NotFound = () => {
  useTitle("Page not found");
  return (
    <div className="container page container-narrow">
      <div className="empty">
        <h1>Page not found</h1>
        <p className="muted">The page you're looking for doesn't exist or has moved.</p>
        <div className="row">
          <Link className="btn btn-primary" to="/">
            Go to the home page
          </Link>
        </div>
      </div>
    </div>
  );
};
