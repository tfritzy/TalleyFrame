import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/marketing/legal-page";

export const metadata: Metadata = { title: "Terms of service", description: "The terms for using Tallyframe." };

export default function TermsPage() {
  return (
    <LegalPage title="Terms of service" updated="December 17, 2026">
      <p>These terms cover your use of Tallyframe, the website at tallyframe.app and its API. By creating an account or starting a count you agree to them.</p>

      <h2>Your account</h2>
      <p>You need to give a real email address and keep your password and API keys safe. You are responsible for what happens under your account. You must be at least 16 years old, or the age of digital consent where you live, to use Tallyframe.</p>

      <h2>Your video</h2>
      <p>You keep all rights to the video you upload and the results we make from it. You give us permission to store and process your video only to provide the service to you. We don&apos;t use your video to train models and we don&apos;t sell it.</p>
      <p>You must have the right to upload the video and to record the people and places in it. Follow the laws where you film, including laws on recording people in public and private places. Don&apos;t upload video that is illegal, or use Tallyframe to track or identify specific people.</p>

      <h2>Counts and accuracy</h2>
      <p>
        Counts are made by computer vision models and can be wrong, especially in poor light, at low resolution or when objects hide each other. Check the playback before you rely on a count. Tallyframe isn&apos;t meant for decisions where a wrong count could put someone in danger.
      </p>

      <h2>Payments</h2>
      <ul>
        <li>Prices are shown on the <Link href="/pricing" className="text-accent hover:underline">pricing page</Link> and at checkout. Payments are handled by Stripe.</li>
        <li>Plans renew each month or year until you cancel. You can cancel any time from Billing, and your plan runs to the end of the period you paid for.</li>
        <li>Plan minutes reset each period and don&apos;t roll over. Minutes you buy separately don&apos;t expire while your account is open.</li>
        <li>If a count fails because of a problem on our side, we return the minutes or refund the payment for that count. For other refunds, email support@tallyframe.app.</li>
      </ul>

      <h2>Fair use</h2>
      <p>Don&apos;t try to get around usage limits, make many accounts to get more free minutes, overload the service, or access other people&apos;s data. We may suspend accounts that do.</p>

      <h2>Keeping and deleting data</h2>
      <p>We keep uploaded video and playback for 30 days and your count results until you delete them. Video uploaded without an account is deleted after 24 hours. You can delete a count or your whole account at any time.</p>

      <h2>The service</h2>
      <p>
        We work to keep Tallyframe running and your data safe, but the service is provided as is, without warranties. To the extent the law allows, our total liability to you is limited to what you paid us in the 12 months before the claim. We may change these terms and will email account holders about important changes before they take effect.
      </p>

      <h2>Contact</h2>
      <p>
        Questions about these terms go to <a href="mailto:support@tallyframe.app" className="text-accent hover:underline">support@tallyframe.app</a>.
      </p>
    </LegalPage>
  );
}
