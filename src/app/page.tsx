import OSList from "@/components/oslist";

export default async function Home() {
  return (
    // Width: oslist.tsx (centred grids; a full-width timeline).
    <div className="p-4 md:p-6">
      <OSList />
    </div>
  );
}
