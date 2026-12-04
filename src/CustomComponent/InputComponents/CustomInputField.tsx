


import { JSX, useState } from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { ChevronDown, CheckCircle2, Eye, FileText, RefreshCw, Trash2 } from "lucide-react";
import { Command, CommandInput, CommandList, CommandEmpty, CommandGroup, CommandItem } from "@/components/ui/command";
import { Badge } from "@/components/ui/badge";
import { SearchSelectList } from "./SearchSelectList";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

type Option = { label: string; value: string | number; /** shown below the label, e.g. "(TCS · Coimbatore)" */ sublabel?: string };

export interface CustomInputFieldProps {
  field: string;
  label: string;
  require?: boolean;
  view?: boolean;
  type?: string;
  options?: string | Option[]; // string -> key in optionsData, or array of options
  input?: boolean;
  className?: string;
  disabled?: boolean;
  value?: any;
  onChange?: (value: any) => void;
  optionsData?: Record<string, Option[]>;
  error?: string | null;
  placeholder?: string;
  maxLength?: number;
  show?: boolean;
  showToggle?: boolean;
  /**
   * search-select only: fetch the options matching the typed keyword from the server instead of receiving the
   * whole list in `options` (e.g. products — see utils/productSearch.ts). Nothing is requested until the
   * dropdown is opened.
   */
  remoteSearch?: (query: string, signal?: AbortSignal) => Promise<{ items: Option[]; total: number }>;
  /** search-select only: label to show for `value` when it is not in `options` (always the case with remoteSearch). */
  selectedLabel?: string;
  [key: string]: any;
}

export function CustomInputField({
  field,
  label,
  require = false,
  view = true,
  type = "text",
  options = [],
  input = true,
  className,
  disabled = false,
  value,
  onChange = () => {},
  optionsData = {},
  error,
  placeholder,
  maxLength,
  show = true,
  showToggle = false,
  remoteSearch,
  selectedLabel: selectedLabelProp,
  ...props
}: CustomInputFieldProps): JSX.Element | null {
  // hide S.No exactly like original
  if (label === "S.No") {
    return null;
  }

  const getOptionsArray = (): Option[] => {
    if (typeof options === "string") {
      return optionsData[options] ?? [];
    }
    return Array.isArray(options) ? options : [];
  };

  const optionsArray = getOptionsArray();

  const [searchOpen, setSearchOpen] = useState(false);
  // Remote search-select: the option the user last picked, so its label stays on the button even though
  // `options` does not hold it.
  const [pickedOption, setPickedOption] = useState<Option | null>(null);
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);

  // eventOrValue can be a native event or a direct value (from Select / Switch / Checkbox)
  const handleChange = (eventOrValue: any) => {
    let actualValue: any;

    // React change event (Input or Textarea)
    if (
      eventOrValue &&
      typeof eventOrValue === "object" &&
      "target" in eventOrValue &&
      eventOrValue.target !== undefined
    ) {
      actualValue = eventOrValue.target.value;
    } else {
      // direct value from Select onValueChange, onCheckedChange etc.
      actualValue = eventOrValue;
    }

    try {
      onChange(actualValue);
    } catch {
      // swallow if onChange not provided or errors
      // (keeps parity with original untyped behavior)
    }
  };

  /**
   * Local reusable FileUploadField used only by the "file" input case.
   * - `fileValue` is expected to be a File | null
   * - calls `onFileChange(File | null)` when file is selected or cleared
   */
  const FileUploadField = ({
   label,
    name,
    fileValue,
    onFileChange,
  }: {
   label: string;
    name: string;
    fileValue: File | null | undefined;
    onFileChange: (f: File | null) => void;
  }) => {
    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files && e.target.files.length > 0 ? e.target.files[0] : null;
      onFileChange(file);
    };

    // Opens the chosen file (or an already-stored URL) in a new tab.
    const viewFile = () => {
      if (fileValue instanceof File) {
        const url = URL.createObjectURL(fileValue);
        window.open(url, "_blank", "noopener");
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      } else if (typeof fileValue === "string" && fileValue) {
        window.open(fileValue, "_blank", "noopener,noreferrer");
      }
    };

    const hasFile = fileValue instanceof File || (typeof fileValue === "string" && Boolean(fileValue));
    const fileName =
      fileValue instanceof File ? fileValue.name : String(fileValue ?? "").split("/").pop() || "Document";
    const fileSize = fileValue instanceof File ? `${Math.max(1, Math.round(fileValue.size / 1024))} KB · uploaded` : "Fetched automatically — no upload needed";

    if (!hasFile) {
      return (
        <div className="flex items-center gap-2">
          <Input
            id={name}
            type="file"
            name={name}
            accept="application/pdf,image/*"
            onChange={handleFileChange}
            className="flex-1"
          />
        </div>
      );
    }

    return (
      <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/30 px-3 py-2">
        <FileText className="h-4 w-4 shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium" title={fileName}>{fileName}</p>
          {fileSize && <p className="text-xs text-muted-foreground">{fileSize}</p>}
        </div>
        <Button type="button" variant="outline" size="sm" onClick={viewFile}>
          <Eye className="mr-1.5 h-3.5 w-3.5" /> View
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="text-destructive hover:text-destructive"
          onClick={() => onFileChange(null)}
        >
          <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Delete
        </Button>
        <label className="inline-flex h-8 cursor-pointer items-center rounded-md border bg-background px-3 text-sm font-medium hover:bg-accent">
          <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Re-upload
          <input
            id={name}
            type="file"
            name={name}
            accept="application/pdf,image/*"
            className="sr-only"
            onChange={handleFileChange}
          />
        </label>
      </div>
    );
  };

  const renderInput = (): JSX.Element => {
    const inputType = type?.toLowerCase?.() ?? "text";

    switch (inputType) {
      case "textarea":
        return (
          <Textarea
            name={field}
            className={cn(className, error && "border-red-500")}
            disabled={disabled}
            rows={3}
            placeholder={placeholder}
            value={value ?? ""}
            onChange={handleChange}
            required={require}
            {...props}
          />
        );

      case "select":
        return (
          <Select
            name={field}
            value={value ? String(value) : ""}
            onValueChange={(v: string) => handleChange(v)}
            disabled={disabled}
            required={require}
          >
            <SelectTrigger className={cn(className, error && "border-red-500")}>
              <SelectValue placeholder={`Select ${label}`}>
                {(() => {
                  const sel = optionsArray.find((o) => String(o.value) === String(value));
                  return sel ? (sel.sublabel ? `${sel.label} ${sel.sublabel}` : sel.label) : undefined;
                })()}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {optionsArray.map((option) => (
                <SelectItem key={option.value} value={String(option.value)}>
                  {option.sublabel ? (
                    <span className="flex flex-col items-start leading-tight">
                      <span>{option.label}</span>
                      <span className="text-xs text-muted-foreground">{option.sublabel}</span>
                    </span>
                  ) : option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        );

      case "search-select": {
        const selectedLabel =
          optionsArray.find((opt) => String(opt.value) === String(value))?.label ??
          (pickedOption && String(pickedOption.value) === String(value) ? pickedOption.label : undefined) ??
          (value !== undefined && value !== null && value !== "" ? selectedLabelProp : undefined);

        return (
          <Popover open={searchOpen} onOpenChange={setSearchOpen}>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="outline"
                role="combobox"
                className={cn("w-full justify-between font-normal", className, error && "border-red-500")}
                disabled={disabled}
              >
                <span className={cn("truncate", !selectedLabel && "text-muted-foreground")}>
                  {selectedLabel ?? placeholder ?? `Select ${label}`}
                </span>
                <ChevronDown className="h-4 w-4 opacity-50 shrink-0" />
              </Button>
            </PopoverTrigger>
            {/* As wide as the box it opens from (at least 22rem, never wider than the screen); a long option wraps onto more
                lines so all of it can be read. This was `w-[--radix-popover-trigger-width]`, which Tailwind v4 does not
                generate, so the list sized itself to its longest option and ran to the edge of the page. */}
            <PopoverContent className="w-[var(--radix-popover-trigger-width)] min-w-[22rem] max-w-[calc(100vw-2rem)] p-0" align="start">
              <SearchSelectList
                label={label}
                options={optionsArray}
                remoteSearch={remoteSearch}
                onSelect={(v, option) => {
                  setPickedOption(option);
                  handleChange(v);
                  setSearchOpen(false);
                }}
              />
            </PopoverContent>
          </Popover>
        );
      }

      case "checkbox":
        return (
          <Checkbox
            name={field}
            checked={Boolean(value)}
            onCheckedChange={(checked: boolean) => handleChange(checked)}
            disabled={disabled}
            className={cn(className)}
            {...props}
          />
        );
        case "checkboxs":
  return (
    <>
      {optionsArray.map((option: Option) => (
        <div key={option.value} className="flex items-center space-x-2">
          <Checkbox
            id={`${field}-${option.value}`}
            name={field}
            checked={Array.isArray(value) ? value.includes(option.value) : value === option.value}
            onCheckedChange={(checked: boolean) => {
              // Handle multiple checkbox selections
              if (Array.isArray(value)) {
                const newValue = checked
                  ? [...value, option.value]
                  : value.filter((v: string) => v !== option.value);
                handleChange(newValue);
              } else {
                handleChange(checked ? option.value : null);
              }
            }}
            disabled={disabled}
          />
          <Label 
            htmlFor={`${field}-${option.value}`} 
            className="text-sm font-normal cursor-pointer"
          >
            {option.label}
          </Label>
        </div>
      ))}
    </>
  );


      case "switch":
        return (
          <Switch
            name={field}
            checked={Boolean(value)}
            onCheckedChange={(checked: boolean) => handleChange(checked)}
            disabled={disabled}
            className={cn(className)}
            {...props}
          />
        );

      case "number":
        return (
          <Input
            name={field}
            type="number"
            placeholder={placeholder}
            className={cn(className, error && "border-red-500")}
            disabled={disabled}
            value={value ?? ""}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
              const newValue = e.target.value;
              // Limit number of digits if maxLength provided
              if (maxLength && newValue.length > maxLength) {
                // ignore input beyond maxLength
                return;
              }
              handleChange(e);
            }}
            required={require}
            {...props}
          />
        );

      case "email":
        return (
          <Input
            name={field}
            type="email"
            placeholder={placeholder}
            className={cn(className, error && "border-red-500")}
            disabled={disabled}
            value={value ?? ""}
            onChange={handleChange}
            required={require}
            {...props}
          />
        );
      case "password":
        return (
          <div className="relative">
            <Input
              name={field}
              type={isPasswordVisible ? "text" : "password"}
              placeholder={placeholder}
              className={cn(showToggle && "pr-11", className, error && "border-red-500")}
              disabled={disabled}
              value={value ?? ""}
              maxLength={maxLength}
              onChange={handleChange}
              required={require}
              {...props}
            />
            {showToggle && (
              <button
                type="button"
                aria-label={isPasswordVisible ? "Hide password" : "Show password"}
                aria-pressed={isPasswordVisible}
                onClick={() => setIsPasswordVisible((visible) => !visible)}
                className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-xl text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/30"
              >
                <Eye className="h-4 w-4" />
              </button>
            )}
          </div>
        );
        case "radio":
          
  return (
    <RadioGroup
      name={field}
      value={value ?? 'true'}
      onValueChange={(v: string) => handleChange(v)}
      disabled={disabled}
      className={cn("flex flex-wrap gap-2", className, error && "border-red-500")}
    >
      {optionsArray.map((option) => (
        <div key={option.value} className="flex items-center space-x-2">
          <RadioGroupItem value={String(option.value)} id={`${field}-${option.value}`} />
          <Label
            htmlFor={`${field}-${option.value}`}
            className="text-sm font-normal cursor-pointer"
          >
            {option.label}
          </Label>
        </div>
      ))}
    </RadioGroup>
  );



      case "date":
        return (
          <Input
            name={field}
            type="date"
            className={cn(className, error && "border-red-500")}
            disabled={disabled}
            value={value ?? ""}
            onChange={handleChange}
            required={require}
            {...props}
          />
        );

      case "file":
        // value is expected to be File | null
        return (
          <FileUploadField
            label={label}
            name={field}
            fileValue={value}
            onFileChange={(f: File | null) => handleChange(f)}
          />
        );
     

      case "multi-select":
        return (
          <div className={cn("space-y-2", className)}>
            {/* Selected items wrap onto new lines once they run out of width,
                on every screen size — a location with several companies/
                divisions/branches selected must not spill off the row. */}
            {value?.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600 py-1">
                {value
                  .map((val: string) => optionsArray.find((opt) => opt.value === val)?.label)
                  .filter(Boolean)
                  .map((label: string, idx: number) => (
                    <span key={idx} className="bg-slate-100 px-2 py-1 rounded">
                      {label}
                    </span>
                  ))}
              </div>
            )}
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" className="w-full justify-between">
                  <span className="truncate">
                    {value?.length > 0 ? `${value.length} selected` : "Select options..."}
                  </span>
                  <ChevronDown className="h-4 w-4 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-full p-0" align="start">
                <Command>
                  <CommandInput placeholder="Search options..." />
                  <CommandList>
                    <CommandEmpty>No options found.</CommandEmpty>
                    <CommandGroup>
                      {optionsArray.length > 0 && (
                        <CommandItem
                          onSelect={() => {
                            const allValues = optionsArray.map((o) => o.value);
                            const allSelected = allValues.every((v) => value?.includes(v));
                            handleChange(allSelected ? [] : allValues);
                          }}
                          className="flex items-center space-x-2 font-medium"
                        >
                          <Checkbox
                            checked={
                              optionsArray.every((o) => value?.includes(o.value))
                                ? true
                                : optionsArray.some((o) => value?.includes(o.value))
                                  ? "indeterminate"
                                  : false
                            }
                            className="data-[state=checked]:bg-blue-600 data-[state=checked]:border-blue-600"
                          />
                          <span>Select All</span>
                        </CommandItem>
                      )}
                      {optionsArray.map((option) => (
                        <CommandItem
                          key={option.value}
                          onSelect={() => {
                            const newValue = value?.includes(option.value)
                              ? value.filter((v: string) => v !== option.value)
                              : [...(value || []), option.value];
                            handleChange(newValue);
                          }}
                          className="flex items-center space-x-2"
                        >
                          <Checkbox
                            checked={value?.includes(option.value)}
                            className="data-[state=checked]:bg-blue-600 data-[state=checked]:border-blue-600"
                          />
                          <span>{option.label}</span>
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  </CommandList>
                </Command>
              </PopoverContent>
            </Popover>
          </div>
        );

      default:
        return (
          <Input
            name={field}
            type={inputType}
            placeholder={placeholder}
            className={cn(className, error && "border-red-500")}
            disabled={disabled}
            value={value ?? ""}
            maxLength={maxLength}
            onChange={handleChange}
            required={require}
            {...props}
          />
        );
    }
  };

  // If `show` prop is false, don't render (keeps your original `show` default behavior)
  if (show === false) return null;

  return (
    <div className="space-y-2">
      <Label
        htmlFor={field}
        className={cn(
          "text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70",
          require && "after:content-['*'] after:text-red-500 after:ml-1"
        )}
      >
        {label}
      </Label>

      <div className="space-y-1">
        {renderInput()}
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    </div>
  );
}
