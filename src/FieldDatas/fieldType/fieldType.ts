export interface OptionType {
  value: string | number;
  label: string;
}

export type FieldInputType =
  | "text"
  | "number"
  | "select"
  | "search-select"
  | "multi-select"
  | "date"
  | "email"
  | "textarea"
  | "checkbox"
  | "radio"
  | "file";

export interface FieldType {
  field: string;
  label: string;
  require?: boolean;
  view?: boolean;
  type: FieldInputType;
  input?: boolean;
  placeholder?: string;
  options?: OptionType[] | any[];
  /**
   * search-select only: instead of a ready-made `options` list, ask the server for the options matching what
   * the user types (see utils/productSearch.ts). Nothing is downloaded until the dropdown is opened/typed in.
   */
  remoteSearch?: (query: string, signal?: AbortSignal) => Promise<{ items: OptionType[]; total: number }>;
  defaultValue?: any;
  disabled?: boolean;
}
