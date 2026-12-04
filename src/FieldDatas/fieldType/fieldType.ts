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
  /**
   * remoteSearch only: the row field that holds the display label of the saved value (e.g. "hsn_label" next to "hsn_code").
   * With a remote list the saved value is not in any ready-made `options`, so an Edit form shows this instead of the raw id.
   */
  labelField?: string;
  /** Master list column only: show a long text on one line of fixed width (full text on hover) instead of stretching the table. */
  truncate?: boolean;
  /** Master Add/Edit form only: span both columns of the form (for a long text such as a description). */
  fullWidth?: boolean;
  defaultValue?: any;
  disabled?: boolean;
}
