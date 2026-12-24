import type { Metadata } from "next";
import Link from "next/link";
import { PolicyPage, PolicySection } from "@/components/legal";
import { ACCESS_EMAIL, APP_NAME, CHAT_NAME, COMPANY_NAME, MAIN_DOMAIN } from "@/lib/config";
import { PEAK_HOURS } from "@/lib/limits";
import { REFUND_POLICY, sgd } from "@/lib/refunds";

export const metadata: Metadata = { title: "Terms and Conditions" };

const link = "underline underline-offset-2 hover:text-ink";

export default function Page() {
  return (
    <PolicyPage
      title="Terms and Conditions"
      updated="12 December 2026"
      intro={
        <p>
          These terms apply to {APP_NAME}, {CHAT_NAME} and the other services at {MAIN_DOMAIN} (the &ldquo;Service&rdquo;), run by{" "}
          {COMPANY_NAME} (&ldquo;we&rdquo;, &ldquo;us&rdquo;) in Singapore. By creating an account, using the Service or paying for a plan,
          you agree to them. If you don&apos;t agree, please don&apos;t use the Service.
        </p>
      }
    >
      <PolicySection n={1} title="Accounts">
        <ul>
          <li>Keep your login details private. You are responsible for what happens on your account.</li>
          <li>Give accurate details, such as your name, email and school level.</li>
          <li>
            Students under 18 need a parent or guardian&apos;s permission. A parent who adds or links a child&apos;s account agrees to these
            terms for that child and is responsible for paying for the child&apos;s plan.
          </li>
          <li>We may approve new accounts by hand, and we may refuse or close an account that breaks these terms.</li>
        </ul>
      </PolicySection>

      <PolicySection n={2} title="Plans and payment">
        <ul>
          <li>
            New accounts may get a free trial. After it ends, the AI features need a paid plan. Prices are in Singapore dollars and are the full
            amount you pay. We are not GST-registered, so no GST is added.
          </li>
          <li>
            Each payment buys one period of the plan (shown when you pay). You choose how to pay:
            <ul className="mt-1.5">
              <li>
                <strong>Subscription (card):</strong> renews automatically, charging the same card at the start of each new period, until you
                turn renewal off on the Family or Plans page. Turning it off stops future charges; you keep the plan until the end of the
                period already paid for. If a renewal fails, we may try the card again, and access pauses when the paid period ends.
              </li>
              <li>
                <strong>One-off (PayNow or card):</strong> pays for one period and never renews.
              </li>
            </ul>
          </li>
          <li>A subscription keeps the price it started at for as long as it renews. A promo code applies to the first payment only.</li>
          <li>
            Online payments by card or PayNow are handled by Stripe; we never see your card details. You can also pay by PayNow transfer with
            the reference code we give you, which we confirm by hand.
          </li>
          <li>If you change plan with paid time left, that time moves to the new plan, converted by the two plans&apos; prices.</li>
          <li>We may change plan prices or what plans include. Changes don&apos;t affect a period you have already paid for.</li>
        </ul>
      </PolicySection>

      <PolicySection n={3} title="Usage limits">
        <ul>
          <li>
            Each plan has usage limits that reset every 5 hours, every day and every week. Usage is measured in tokens: everything sent to and
            received from the AI, including cached input, counts. Higher AI tiers count more per token.
          </li>
          <li>
            On some plans, usage on {PEAK_HOURS.label} (Singapore time) counts extra, as shown on the Plans page.
          </li>
          <li>When a limit is reached, the AI pauses until it resets. Unused usage doesn&apos;t carry over.</li>
          <li>We may limit or pause use that looks automated, shared between people, or harmful to the Service.</li>
        </ul>
      </PolicySection>

      <PolicySection n={4} title="Refunds">
        <p>
          You can get a refund within {REFUND_POLICY.windowHours} hours of paying if no more than {REFUND_POLICY.maxUsagePercent}% of the
          plan&apos;s usage has been used, less a {sgd(REFUND_POLICY.feeCents)} administrative fee. The full rules are in our{" "}
          <Link href="/refunds" className={link}>
            Refund policy
          </Link>
          .
        </p>
      </PolicySection>

      <PolicySection n={5} title="The AI and its answers">
        <ul>
          <li>
            Answers, worksheets, papers and marking are made by AI. They can be wrong, incomplete or out of date. Check important answers with
            a teacher, textbook or official syllabus.
          </li>
          <li>The Service is a study aid. It doesn&apos;t replace teachers, schools or professional advice, and we don&apos;t promise any grade.</li>
          <li>AI providers we work with process what you send to produce answers.</li>
        </ul>
      </PolicySection>

      <PolicySection n={6} title="Acceptable use">
        <p>You must not use the Service to:</p>
        <ul>
          <li>Cheat in exams or graded work where AI help isn&apos;t allowed.</li>
          <li>Make content that is illegal, hateful, sexual involving minors, harassing, or meant to harm someone.</li>
          <li>Try to break into, overload, test the security of, or get around the limits of the Service without our written permission.</li>
          <li>Share, resell or automate access to your account.</li>
          <li>Upload material you don&apos;t have the right to share.</li>
        </ul>
      </PolicySection>

      <PolicySection n={7} title="Your content">
        <p>
          What you write and upload stays yours. You let us store and process it to run the Service for you. Chats on {CHAT_NAME} are deleted
          after a period of inactivity, as shown in the app. You can delete your account at any time from your account settings.
        </p>
      </PolicySection>

      <PolicySection n={8} title="Our content">
        <p>
          The Service, its design, and the question bank, papers and other material we provide belong to us or our licensors. You may use them
          for your own study, but not copy, sell or republish them.
        </p>
      </PolicySection>

      <PolicySection n={9} title="Personal data">
        <p>
          We collect only what we need to run the Service: account details, your study and chat content, usage records and payment records. We
          handle personal data in line with Singapore&apos;s Personal Data Protection Act. To ask what we hold about you, or to have it
          corrected or deleted, email us.
        </p>
      </PolicySection>

      <PolicySection n={10} title="Availability and changes">
        <p>
          We work to keep the Service running but can&apos;t promise it will always be available or error-free. We may change, add or remove
          features. If we close a paid service, we will refund the unused part of any period you have paid for.
        </p>
      </PolicySection>

      <PolicySection n={11} title="Suspension and closing accounts">
        <p>
          We may suspend or close an account that breaks these terms. If we close an account without a breach on your part, we refund the
          unused part of the current paid period.
        </p>
      </PolicySection>

      <PolicySection n={12} title="Liability">
        <p>
          To the extent the law allows, the Service is provided &ldquo;as is&rdquo;, and we are not liable for indirect or consequential loss,
          or for decisions made on the basis of AI answers. Our total liability to you is limited to what you paid us in the 3 months before the
          claim. Nothing in these terms limits liability that can&apos;t be limited under Singapore law.
        </p>
      </PolicySection>

      <PolicySection n={13} title="Changes to these terms">
        <p>
          We may update these terms. We will show the date of the latest version on this page, and tell you in the app about important changes.
          Using the Service after a change means you accept it.
        </p>
      </PolicySection>

      <PolicySection n={14} title="Law and contact">
        <p>
          These terms are governed by the laws of Singapore, and disputes go to the courts of Singapore. Questions? Email{" "}
          <a href={`mailto:${ACCESS_EMAIL}`} className={link}>
            {ACCESS_EMAIL}
          </a>
          .
        </p>
      </PolicySection>
    </PolicyPage>
  );
}
