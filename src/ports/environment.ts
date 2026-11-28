// The process environment the configuration reads.
export interface Environment {
  get(name: string): string | undefined;
  // A path with a leading ~ resolved against the home directory.
  expandHome(value: string): string;
}
