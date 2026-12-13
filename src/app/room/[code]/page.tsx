import { RoomClient } from "@/components/RoomClient";

export const metadata = { title: "Slips — room" };

export default async function RoomPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <RoomClient code={code.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6)} />;
}
