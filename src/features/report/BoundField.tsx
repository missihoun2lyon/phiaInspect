/**
 * Champ texte relié à une valeur du dossier : la saisie reste locale et n'est enregistrée qu'en quittant le champ,
 * ce qui évite de réécrire le dossier à chaque lettre sur les longs textes du rapport.
 */
import { useEffect, useState } from 'react';
import type { TextInputProps } from 'react-native';
import { Field } from '../../ui/components';

interface Props extends Omit<TextInputProps, 'value' | 'onChangeText'> {
  label: string;
  value: string;
  onCommit: (v: string) => void;
  hint?: string;
}

export function BoundField({ label, value, onCommit, hint, ...rest }: Props) {
  const [local, setLocal] = useState(value);
  useEffect(() => setLocal(value), [value]);
  return (
    <Field
      {...rest}
      label={label}
      hint={hint}
      value={local}
      onChangeText={setLocal}
      onEndEditing={() => { if (local !== value) onCommit(local); }}
      onBlur={() => { if (local !== value) onCommit(local); }}
    />
  );
}
