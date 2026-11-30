import { invoke } from "@tauri-apps/api/core";

export type GeneratorOptions = {
  length: number;
  lower: boolean;
  upper: boolean;
  digits: boolean;
  symbols: boolean;
};

export function generatePassword(options: GeneratorOptions) {
  return invoke<string>("generate_password", options);
}

export function passwordStrength(password: string) {
  return invoke<number>("password_strength", { password, inputs: [] });
}

export function copyPassword(text: string) {
  return invoke("copy_to_clipboard", { text });
}
