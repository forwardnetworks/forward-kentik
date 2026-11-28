// Parsing of the Kentik token file and the authentication requirements.
export const DEFAULT_TOKEN_FILE = "~/kentik.token";
const DEFAULT_API_URL = "https://api.kentik.com";
const DEFAULT_PORTAL_URL = "https://portal.kentik.com";

export interface KentikFileAuth {
  email?: string;
  token?: string;
  portalPassword?: string;
  apiUrl?: string;
  portalUrl?: string;
}

export interface KentikApiConfig {
  apiUrl: string;
  portalUrl: string;
  email: string;
  token: string | undefined;
}

export interface KentikPortalConfig {
  portalUrl: string;
  email: string;
  password: string;
}

// The Kentik variables the configuration reads, as the environment supplied them.
export interface KentikVariables {
  KENTIK_API_URL?: string;
  KENTIK_PORTAL_URL?: string;
  KENTIK_EMAIL?: string;
  KENTIK_TOKEN?: string;
  KENTIK_PORTAL_PASSWORD?: string;
  KENTIK_PASSWORD?: string;
}

export const parseKentikTokenFile = (content: string): KentikFileAuth => {
  const trimmed = content.trim();
  if (!trimmed) {
    return {};
  }

  if (trimmed.startsWith("{")) {
    const parsed = JSON.parse(trimmed);
    return {
      email: parsed.email || parsed.user || parsed.username,
      token: parsed.token || parsed.apiToken || parsed.api_token,
      portalPassword: parsed.password || parsed.portalPassword || parsed.portal_password,
      apiUrl: parsed.apiUrl || parsed.api_url,
      portalUrl: parsed.portalUrl || parsed.portal_url,
    };
  }

  const envEntries: Record<string, string> = Object.fromEntries(
    trimmed
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && line.includes("="))
      .map((line) => {
        const separator = line.indexOf("=");
        return [line.slice(0, separator).trim(), line.slice(separator + 1).trim()];
      }),
  );
  if (Object.keys(envEntries).length > 0) {
    return {
      email: envEntries.KENTIK_EMAIL || envEntries.EMAIL,
      token: envEntries.KENTIK_TOKEN || envEntries.KENTIK_API_TOKEN || envEntries.TOKEN,
      portalPassword:
        envEntries.KENTIK_PORTAL_PASSWORD || envEntries.KENTIK_PASSWORD || envEntries.PASSWORD,
      apiUrl: envEntries.KENTIK_API_URL,
      portalUrl: envEntries.KENTIK_PORTAL_URL,
    };
  }

  const parts = trimmed
    .split(/[\r\n,]+/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 1 && parts[0].includes(":") && parts[0].includes("@")) {
    const [email, token] = parts[0].split(":", 2);
    return { email, token };
  }

  const email = parts.find((part) => part.includes("@"));
  const token = parts.find((part) => !part.includes("@") && /^[A-Za-z0-9_-]{20,}$/.test(part));
  const apiUrl = parts.find((part) => /^https:\/\/api\.kentik\./.test(part));
  const portalUrl = parts.find((part) => /^https:\/\/portal\.kentik\./.test(part));
  const portalPassword = [...parts]
    .reverse()
    .find(
      (part) =>
        part !== email &&
        part !== token &&
        part !== apiUrl &&
        part !== portalUrl &&
        !part.includes("@"),
    );

  return {
    email,
    token,
    portalPassword,
    apiUrl,
    portalUrl,
  };
};

// The token file's credentials; a file without a token is refused, naming the file as given.
export const kentikAuthFromFile = (content: string, tokenFile: string): KentikFileAuth => {
  const parsed = parseKentikTokenFile(content);
  if (!parsed.token) {
    throw new Error(`Kentik token file does not contain a token: ${tokenFile}`);
  }
  return parsed;
};

// The token file is read only when the environment does not supply the token.
export const kentikApiNeedsTokenFile = (variables: KentikVariables): boolean => !variables.KENTIK_TOKEN;

export const kentikApiConfig = (variables: KentikVariables, fileAuth: KentikFileAuth): KentikApiConfig => ({
  apiUrl: variables.KENTIK_API_URL || fileAuth.apiUrl || DEFAULT_API_URL,
  portalUrl: variables.KENTIK_PORTAL_URL || fileAuth.portalUrl || DEFAULT_PORTAL_URL,
  email: variables.KENTIK_EMAIL || fileAuth.email || "",
  token: variables.KENTIK_TOKEN || fileAuth.token,
});

// The token file is read only when the environment does not supply both the email and a password.
export const kentikPortalNeedsTokenFile = (variables: KentikVariables): boolean =>
  !(variables.KENTIK_EMAIL && (variables.KENTIK_PORTAL_PASSWORD || variables.KENTIK_PASSWORD));

export const kentikPortalConfig = (variables: KentikVariables, fileAuth: KentikFileAuth): KentikPortalConfig => ({
  portalUrl: variables.KENTIK_PORTAL_URL || fileAuth.portalUrl || DEFAULT_PORTAL_URL,
  email: variables.KENTIK_EMAIL || fileAuth.email || "",
  password: variables.KENTIK_PORTAL_PASSWORD || variables.KENTIK_PASSWORD || fileAuth.portalPassword || "",
});

export const requireKentikAuth = (config: { email?: string; token?: string }): void => {
  const missing: string[] = [];
  if (!config.email) {
    missing.push("KENTIK_EMAIL");
  }
  if (!config.token) {
    missing.push("KENTIK_TOKEN or KENTIK_TOKEN_FILE");
  }
  if (missing.length > 0) {
    throw new Error(`Missing Kentik auth: ${missing.join(", ")}`);
  }
};

export const requireKentikPortalAuth = (config: { email?: string; password?: string }): void => {
  const missing: string[] = [];
  if (!config.email) {
    missing.push("KENTIK_EMAIL");
  }
  if (!config.password) {
    missing.push("KENTIK_PORTAL_PASSWORD");
  }
  if (missing.length > 0) {
    throw new Error(`Missing Kentik portal auth: ${missing.join(", ")}`);
  }
};
