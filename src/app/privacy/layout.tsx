import BackPageLayout from "@/components/layout/BackPageLayout";

export default function PrivacyLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <BackPageLayout>{children}</BackPageLayout>;
}
