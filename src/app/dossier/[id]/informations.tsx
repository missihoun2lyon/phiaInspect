import { router } from 'expo-router';
import { DossierForm } from '../../../features/dossier/DossierForm';
import { useDossierStore, useInspection } from '../../../state/dossierStore';

export default function DossierInfoScreen() {
  const insp = useInspection();
  const mutate = useDossierStore((s) => s.mutate);
  return (
    <DossierForm
      submitLabel="Enregistrer"
      initial={{
        client: insp.client.name, siteName: insp.site.name, address: insp.site.address, date: insp.date,
        inspector: insp.inspector, ref: insp.ref, mission: insp.mission,
      }}
      onSubmit={(v) => {
        mutate((d) => {
          d.client.name = v.client;
          d.site.name = v.siteName;
          d.site.address = v.address;
          d.date = v.date;
          d.inspector = v.inspector;
          d.ref = v.ref;
          d.mission = v.mission || d.mission;
        });
        router.back();
      }}
    />
  );
}
