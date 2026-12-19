import type { Metadata } from "next";
import Link from "next/link";
import { PolicyPage, PolicySection } from "@/components/legal";
import { ACCESS_EMAIL, APP_NAME, CHAT_NAME, COMPANY_NAME } from "@/lib/config";
import { REFUND_POLICY, sgd } from "@/lib/refunds";

export const metadata: Metadata = { title: "Refund policy" };

const HOURS = REFUND_POLICY.windowHours;
const USAGE = `${REFUND_POLICY.maxUsagePercent}%`;
const FEE = sgd(REFUND_POLICY.feeCents);

export default function Page() {
  return (
    <PolicyPage
      title="Refund policy"
      updated="19 December 2026"
      intro={
        <p>
          This policy covers payments for plans and limit resets on {APP_NAME} and {CHAT_NAME}, run by {COMPANY_NAME}. It is part of our{" "}
          <Link href="/terms" className="underline underline-offset-2 hover:text-ink">
            Terms and Conditions
          </Link>
          .
        </p>
      }
    >
      <PolicySection n={1} title="When you can get a refund">
        <p>You can ask for a refund of a plan payment if both of these are true:</p>
        <ul>
          <li>
            You ask within <strong>{HOURS} hours</strong> of the payment going through (for a PayNow transfer, from when we confirmed it).
          </li>
          <li>
            No more than <strong>{USAGE}</strong> of the usage the payment paid for has been used. That is the plan&apos;s weekly usage
            limit over the days the payment added, counted the same way as the limits on your Plans page.
          </li>
        </ul>
        <p>
          This applies to a subscription&apos;s first payment and to each renewal, counted from when that payment went through. Only the latest
          payment for an account can be refunded, and each payment only once.
        </p>
        <p>
          A <strong>full limit reset</strong> bought on the Family page can be refunded within the same {HOURS} hours as long as it hasn&apos;t
          been used yet. Buying a reset doesn&apos;t stop the plan payment before it from being refunded.
        </p>
      </PolicySection>

      <PolicySection n={2} title="Administrative fee">
        <p>
          A <strong>{FEE} administrative fee</strong> is kept from every refund to cover payment processing. For example, if you paid S$11,
          you get back S$9. If you used a promo code, the refund is based on what you actually paid. A payment of {FEE} or less can&apos;t be
          refunded.
        </p>
      </PolicySection>

      <PolicySection n={3} title="How to ask">
        <ul>
          <li>Parents: on the Family page, under Recent payments, tap Ask for a refund.</li>
          <li>{CHAT_NAME} members: on the Plans page, under Recent payments, tap Ask for a refund.</li>
          <li>
            Or email{" "}
            <a href={`mailto:${ACCESS_EMAIL}`} className="underline underline-offset-2 hover:text-ink">
              {ACCESS_EMAIL}
            </a>{" "}
            with the payment&apos;s reference code, within the {HOURS} hours.
          </li>
        </ul>
        <p>The page checks the time and usage when you ask, and tells you straight away if the payment can&apos;t be refunded.</p>
      </PolicySection>

      <PolicySection n={4} title="What happens next">
        <ul>
          <li>We review requests within 2 working days.</li>
          <li>
            Payments made online by card or PayNow are refunded the same way through our payment provider, Stripe. Card refunds usually show
            within 5 to 10 working days, depending on your bank. If a refund can&apos;t go back the same way, we pay it back by PayNow.
          </li>
          <li>PayNow transfers are paid back by PayNow to the account they came from.</li>
          <li>Once a payment is refunded, the days it added are taken off the account. Refunding a limit reset takes the reset back.</li>
          <li>Refunding a subscription payment also ends the subscription, so the card isn&apos;t charged again.</li>
        </ul>
      </PolicySection>

      <PolicySection n={5} title="What can't be refunded">
        <ul>
          <li>Payments outside the {HOURS}-hour window, or after more than {USAGE} of the usage has been used.</li>
          <li>A limit reset that has been used, or that ran out unused 7 days after it was bought.</li>
          <li>Points, shop items, AI boosts and 5-hour resets bought with points, and resets given by us or from a code, which aren&apos;t paid for with money.</li>
          <li>Accounts suspended for breaking the Terms and Conditions.</li>
        </ul>
        <p>
          To stop a subscription without a refund, turn off renewal on the Family or Plans page at any time before the renewal date. You keep the
          plan until the end of the period already paid for, and you won&apos;t be charged again. One-off payments never renew.
        </p>
      </PolicySection>

      <PolicySection n={6} title="Problems with the service">
        <p>
          If something went wrong on our side, such as the AI being unavailable for a long time, email us. We may extend your plan or refund you
          outside this policy. Nothing in this policy takes away rights you have under Singapore law.
        </p>
      </PolicySection>
    </PolicyPage>
  );
}
