import { TestAudienceAndChecklist } from '@/components/test/TestAudienceAndChecklist';
import { TestHeroAndWorkbench } from '@/components/test/TestHeroAndWorkbench';
import {
  TestPricingSection,
  TestSiteFooter,
} from '@/components/test/TestPricingAndFooter';
import { TestSiteHeader } from '@/components/test/TestSiteHeader';
import { TestWorkflowSection } from '@/components/test/TestWorkflowSection';
import { hasClerkPublicConfig } from '@/lib/clerk-config';

export default function TestHomePage() {
  const clerkEnabled = hasClerkPublicConfig();

  return (
    <>
      <TestSiteHeader clerkEnabled={clerkEnabled} activeRoute="home" />

      <main className="flex-1">
        <TestHeroAndWorkbench clerkEnabled={clerkEnabled} />
        <TestWorkflowSection />
        <TestAudienceAndChecklist />
        <TestPricingSection />
      </main>

      <TestSiteFooter />
    </>
  );
}
