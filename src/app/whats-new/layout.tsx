import BackPageLayout from "@/components/layout/BackPageLayout";

export default function WhatsNewLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <BackPageLayout>{children}</BackPageLayout>;
}
