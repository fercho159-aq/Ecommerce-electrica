import StatusLabelsEditor from "@/components/admin/StatusLabelsEditor";
import CatalogsEditor from "@/components/admin/CatalogsEditor";
import BannersEditor from "@/components/admin/BannersEditor";

export default function AdminConfigPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-lg font-bold text-navy">Configuración</h1>
      <StatusLabelsEditor />
      <BannersEditor />
      <CatalogsEditor />
    </div>
  );
}
