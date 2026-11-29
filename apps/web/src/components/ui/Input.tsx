import { useId, type InputHTMLAttributes } from "react";
import "./ui.css";

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
  // Orientacao fixa abaixo do campo (nao some ao digitar, como o placeholder).
  dica?: string;
}

export function Input({ label, id, error, dica, className = "", ...props }: InputProps) {
  // Sem id nem name, um id unico do React: dois campos com o mesmo rotulo (como na virada
  // do ano) nao podem dividir o mesmo id, senao o leitor de tela liga os rotulos ao primeiro.
  const idGerado = useId();
  const inputId = id ?? props.name ?? idGerado;
  return (
    <label className={`ui-field ${className}`.trim()} htmlFor={inputId}>
      <span>
        {label}
        {props.required ? <i className="ui-field__obrigatorio" aria-hidden="true"> *</i> : null}
      </span>
      <input
        id={inputId}
        aria-invalid={Boolean(error)}
        aria-describedby={[dica ? `${inputId}-dica` : "", error ? `${inputId}-error` : ""].filter(Boolean).join(" ") || undefined}
        {...props}
      />
      {dica ? (
        <small className="ui-field__dica" id={`${inputId}-dica`}>
          {dica}
        </small>
      ) : null}
      {error ? (
        <small className="ui-field__error" id={`${inputId}-error`}>
          {error}
        </small>
      ) : null}
    </label>
  );
}
