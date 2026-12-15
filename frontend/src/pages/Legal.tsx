import { Link } from "react-router-dom";
import { useSession } from "../lib/session";

const useNames = () => {
  const { config } = useSession();
  return { name: config?.app_name ?? "Tallyframe", email: config?.support_email ?? "" };
};

export const Terms = () => {
  const { name, email } = useNames();
  return (
    <div className="prose">
      <h1>Terms of service</h1>
      <p className="notice warn small">Draft. Have this reviewed before launch.</p>
      <p>These terms cover your use of {name}. By creating an account or paying for a video, you agree to them.</p>
      <h2>Your videos</h2>
      <p>You keep all rights to the videos you upload and the results. You give us permission to store and process them only to run your counts. You must have the right to upload each video, and you must follow the privacy and surveillance laws that apply to you and the people in it.</p>
      <h2>Acceptable use</h2>
      <p>Don't use {name} to identify, track or harass specific people, to break the law, or to overload or attack the service. We may suspend accounts that do.</p>
      <h2>Plans and payments</h2>
      <p>Subscriptions renew monthly until you cancel in Manage billing, and you keep access until the end of the paid month. Unused monthly minutes don't carry over. Extra minutes last while you have an active plan. Single-video payments are refunded automatically if the count fails.</p>
      <h2>Accuracy</h2>
      <p>Counts come from machine learning models and can be wrong. Check results before relying on them for anything important. The service is provided as is, without warranties, and our liability is limited to what you paid us in the past 12 months.</p>
      <h2>Retention</h2>
      <p>Videos and results are deleted automatically after the retention period of your plan, and you can delete them sooner.</p>
      <h2>Changes and contact</h2>
      <p>We'll email you about material changes to these terms. Questions: {email ? <a href={`mailto:${email}`}>{email}</a> : "see the contact link below"}.</p>
      <p><Link to="/privacy">Privacy policy</Link></p>
    </div>
  );
};

export const Privacy = () => {
  const { name, email } = useNames();
  return (
    <div className="prose">
      <h1>Privacy policy</h1>
      <p className="notice warn small">Draft. Have this reviewed before launch.</p>
      <h2>What we keep</h2>
      <ul>
        <li>Your email address, to sign you in and send results.</li>
        <li>The videos you upload and the counts we make from them, until they expire or you delete them.</li>
        <li>Billing details, which are held by Stripe. We never see your card number.</li>
        <li>Basic logs, such as IP addresses, to keep the service secure. These are kept for 30 days.</li>
      </ul>
      <h2>What we do with it</h2>
      <p>We use your data only to run {name}. We don't sell it, we don't use your videos to train models, and we don't run advertising trackers.</p>
      <h2>Who else handles it</h2>
      <p>Modal runs the counting, Neon stores the database, Cloudflare stores files and serves the site, Stripe takes payments, and Resend sends email.</p>
      <h2>Your choices</h2>
      <p>Delete any video and its results from its page. To delete your account and everything in it, email {email ? <a href={`mailto:${email}`}>{email}</a> : "us"}.</p>
    </div>
  );
};

export const NotFound = () => (
  <div className="card" style={{ maxWidth: 520 }}>
    <h1>Page not found</h1>
    <p className="muted">That page doesn't exist or was deleted.</p>
    <Link className="button" to="/">Go home</Link>
  </div>
);
