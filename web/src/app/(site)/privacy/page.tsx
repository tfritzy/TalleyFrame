import type { Metadata } from "next";
import { LegalPage } from "@/components/marketing/legal-page";

export const metadata: Metadata = { title: "Privacy policy", description: "What Tallyframe collects, why, and how long we keep it." };

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy policy" updated="December 19, 2026">
      <p>This page explains what Tallyframe collects, why, who helps us run the service, and how long we keep things.</p>

      <h2>What we collect</h2>
      <ul>
        <li>Your account details: email, name, and a hashed password, or the basic profile Google, GitHub or Microsoft shares when you sign in with them.</li>
        <li>The videos you upload and the results we make from them, including the positions of the objects we find.</li>
        <li>Billing details, handled by Stripe. We never see or store your card number.</li>
        <li>Basic usage records, like when you uploaded a video or started a count, and your IP address for security and to limit abuse.</li>
      </ul>
      <p>We don&apos;t use advertising trackers, and we don&apos;t sell your data.</p>

      <h2>Why we use it</h2>
      <ul>
        <li>To count your videos, show your results and email you when they&apos;re ready.</li>
        <li>To take payments and keep track of your minutes.</li>
        <li>To keep the service secure and working well.</li>
      </ul>
      <p>We don&apos;t use your video to train models, and we don&apos;t try to identify the people in it.</p>

      <h2>Who helps us</h2>
      <ul>
        <li>Railway runs our website and database.</li>
        <li>Cloudflare stores your video files and protects the site.</li>
        <li>Modal runs the computers that count your video.</li>
        <li>OpenRouter and TypeSafe get small still crops of each vehicle and person, to describe them, like a white SUV or a child on a bike.</li>
        <li>Stripe handles payments.</li>
        <li>Resend sends our emails.</li>
        <li>Google, GitHub and Microsoft, if you choose to sign in with them.</li>
      </ul>
      <p>Each only gets what it needs to do its part.</p>

      <h2>How long we keep things</h2>
      <ul>
        <li>Uploaded video and playback: 30 days, then deleted.</li>
        <li>Video uploaded without an account: 24 hours.</li>
        <li>Count results: until you delete the count or your account.</li>
        <li>Billing records: as long as tax law requires.</li>
      </ul>

      <h2>Your choices</h2>
      <p>
        You can download your results as CSV, delete any count, and delete your account from the Account page. Deleting your account removes your videos, counts and API keys. You can also email us to see, correct or delete your data.
      </p>

      <h2>Cookies</h2>
      <p>We use cookies only to keep you signed in and to remember a video you uploaded before creating an account.</p>

      <h2>Contact</h2>
      <p>
        Questions or requests go to <a href="mailto:support@tallyframe.app" className="link">support@tallyframe.app</a>.
      </p>
    </LegalPage>
  );
}
