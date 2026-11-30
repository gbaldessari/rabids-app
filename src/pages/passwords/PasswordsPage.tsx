import { ButtonHTMLAttributes, useEffect, useState } from "react";
import { Check, Copy, RefreshCw } from "lucide-react";
import { toast } from "../../commons/command";
import { useI18n } from "../../commons/i18n";
import { copyPassword, generatePassword, passwordStrength, GeneratorOptions } from "../../services/passwords/passwords.service";
import "./passwords.css";

const CHARSET_KEYS = ["lower", "upper", "digits", "symbols"] as const;

export function PasswordsPage() {
  const { t } = useI18n();
  const charsets = [
    ["lower", t("lowercase")],
    ["upper", t("uppercase")],
    ["digits", t("digits")],
    ["symbols", t("symbols")],
  ] as const;
  const [options, setOptions] = useState<GeneratorOptions>({
    length: 20,
    lower: true,
    upper: true,
    digits: true,
    symbols: true,
  });
  const [password, setPassword] = useState("");

  useEffect(() => {
    generatePassword(options).then(setPassword);
  }, [options]);

  const enabledSets = CHARSET_KEYS.filter((key) => options[key]).length;

  return (
    <section className="panel generator" aria-label={t("passwordGenerator")}>
      <div className="generated">
        <output key={password} className="mono">
          {password}
        </output>
        <IconButton label={t("regenerate")} className="icon-btn regenerate" onClick={() => setOptions({ ...options })}>
          <RefreshCw />
        </IconButton>
        <CopyButton text={password} label={t("copyGenerated")} done={t("passwordCopied")} />
      </div>
      <Strength password={password} />
      <label className="slider">
        <span>{t("length")}</span>
        <strong>{options.length}</strong>
        <input
          type="range"
          min={8}
          max={64}
          value={options.length}
          onChange={(e) => setOptions({ ...options, length: Number(e.target.value) })}
        />
      </label>
      <div className="chips">
        {charsets.map(([key, label]) => (
          <label key={key} className="chip">
            <input
              type="checkbox"
              checked={options[key]}
              disabled={options[key] && enabledSets === 1}
              onChange={(e) => setOptions({ ...options, [key]: e.target.checked })}
            />
            <Check />
            {label}
          </label>
        ))}
      </div>
    </section>
  );
}
function Strength({ password }: { password: string }) {
  const { t } = useI18n();
  const strength = [t("veryWeak"), t("weak"), t("fair"), t("good"), t("veryStrong")];
  const [score, setScore] = useState(0);

  useEffect(() => {
    passwordStrength(password).then(setScore);
  }, [password]);

  if (!password) return null;
  return (
    <div className="strength" data-score={score}>
      <span className="bar" />
      <span className="label">{strength[score]}</span>
    </div>
  );
}

function IconButton({ label, className = "icon-btn", ...props }: { label: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={className} aria-label={label} title={label} {...props} />;
}

function CopyButton({ text, label, done }: { text: string; label: string; done: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);

  const copy = () =>
    copyPassword(text).then(() => {
      setCopied(true);
      toast(t("copiedClear", { text: done }));
      window.setTimeout(() => setCopied(false), 1500);
    });

  return (
    <IconButton label={label} onClick={copy} disabled={!text} data-copied={copied}>
      {copied ? <Check /> : <Copy />}
    </IconButton>
  );
}
