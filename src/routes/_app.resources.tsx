import { createFileRoute } from "@tanstack/react-router";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { GlobalResourcePool } from "@/components/resources/GlobalResourcePool";
import { ResourceTimesheet } from "@/components/resources/ResourceTimesheet";

export const Route = createFileRoute("/_app/resources")({
  head: () => ({ meta: [{ title: "Resources — Atelier PM" }] }),
  component: ResourcesPage,
});

function ResourcesPage() {
  return (
    <div className="max-w-7xl mx-auto px-6 py-10">
      <div className="mb-8">
        <h1 className="font-serif text-3xl">Team Resources</h1>
        <p className="text-muted-foreground mt-1">
          Manage your global resource pool and monitor their allocations.
        </p>
      </div>

      <Tabs defaultValue="directory" className="w-full">
        <TabsList className="mb-6">
          <TabsTrigger value="directory">Directory</TabsTrigger>
          <TabsTrigger value="timesheet">Timesheet</TabsTrigger>
        </TabsList>

        <TabsContent value="directory" className="space-y-6 mt-0 outline-none">
          <GlobalResourcePool />
        </TabsContent>

        <TabsContent value="timesheet" className="space-y-6 mt-0 outline-none">
          <ResourceTimesheet />
        </TabsContent>
      </Tabs>
    </div>
  );
}
