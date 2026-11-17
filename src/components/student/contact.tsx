import { Mail } from "lucide-react";
import { ButtonLink, Card, CardTitle, Page, PageHeader } from "@/components/ui/core";
import { APP_NAME, SUPPORT_EMAIL } from "@/lib/config";

export function ContactScreen() {
  return (
    <Page>
      <PageHeader
        eyebrow="Help"
        title="Contact us"
        description={`${APP_NAME} is in beta. Questions, problems or ideas? We'd love to hear from you.`}
      />
      <Card>
        <CardTitle description="Tell us your name and what happened, and add a screenshot if you can.">
          Email support
        </CardTitle>
        <p className="font-mono text-[15px] break-all text-ink">{SUPPORT_EMAIL}</p>
        <div>
          <ButtonLink variant="primary" href={`mailto:${SUPPORT_EMAIL}`}>
            <Mail size={16} aria-hidden="true" />
            Write to us
          </ButtonLink>
        </div>
      </Card>
      <Card>
        <CardTitle description="Some things may change or not work perfectly yet. If something looks wrong, please let us know so we can fix it.">
          About the beta
        </CardTitle>
      </Card>
    </Page>
  );
}
