import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { createInspection } from '../domain/inspection';
import { insertInspection } from '../data/repository';
import { DossierForm } from '../features/dossier/DossierForm';

export default function NewDossierScreen() {
  const db = useSQLiteContext();
  return (
    <DossierForm
      withStructure
      submitLabel="Créer le dossier"
      onSubmit={async (v, s) => {
        const insp = createInspection({ ...v, nbLevels: s.nbLevels, aisleCounts: s.aisleCounts, levelCounts: s.levelCounts });
        await insertInspection(db, insp);
        router.replace(`/dossier/${insp.id}/inspection`);
      }}
    />
  );
}
