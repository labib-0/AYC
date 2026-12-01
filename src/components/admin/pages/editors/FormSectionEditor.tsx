"use client";

import React, { useState } from "react";
import Link from "next/link";
import { adminRoute } from "@/config/site-urls";
import {
  FormField,
  FormFieldOption,
  FormFieldType,
  FormSectionData,
} from "@/types/cms";
import {
  Plus,
  Trash2,
  Copy,
  ArrowUp,
  ArrowDown,
  Eye,
  Sliders,
  CheckCircle2,
  ExternalLink,
  ChevronDown,
  Type,
  Mail,
  Phone,
  AlignLeft,
  ListFilter,
  CircleDot,
  CheckSquare,
  SquareCheck,
  HelpCircle,
} from "lucide-react";

interface FormSectionEditorProps {
  data: FormSectionData;
  onChange: (updated: FormSectionData) => void;
  pageId?: number | string;
}

const FIELD_TYPE_CONFIG: Record<
  FormFieldType,
  { label: string; icon: React.ComponentType<{ size?: number; className?: string }>; description: string }
> = {
  short_text: {
    label: "Short Text",
    icon: Type,
    description: "Single-line input for names, titles, or countries.",
  },
  email: {
    label: "Email",
    icon: Mail,
    description: "Email input with browser and server-side validation.",
  },
  phone: {
    label: "Phone Number",
    icon: Phone,
    description: "Telephone input supporting international phone formats.",
  },
  paragraph: {
    label: "Long Answer",
    icon: AlignLeft,
    description: "Multiline textarea for messages and detailed inquiries.",
  },
  dropdown: {
    label: "Dropdown",
    icon: ListFilter,
    description: "Select menu for choosing one option from a list.",
  },
  single_choice: {
    label: "Single Choice",
    icon: CircleDot,
    description: "Radio-button choices where customer selects one option.",
  },
  multiple_choice: {
    label: "Multiple Choice",
    icon: CheckSquare,
    description: "Checkboxes allowing customers to select multiple options.",
  },
  checkbox: {
    label: "Checkbox",
    icon: SquareCheck,
    description: "Single agreement or confirmation checkbox.",
  },
};

function generateFieldId(): string {
  return `fld_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
}

function generateOptionId(): string {
  return `opt_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
}

export function FormSectionEditor({ data, onChange }: FormSectionEditorProps) {
  const [activeTab, setActiveTab] = useState<"editor" | "preview">("editor");
  const [showAddFieldMenu, setShowAddFieldMenu] = useState(false);
  const [previewValues, setPreviewValues] = useState<Record<string, any>>({});
  const [previewSubmitted, setPreviewSubmitted] = useState(false);

  // Normalize data with sensible defaults
  const safeData: FormSectionData = {
    formKey: data?.formKey || "",
    title: data?.title ?? "",
    description: data?.description ?? "",
    fields: Array.isArray(data?.fields) ? data.fields : [],
    submitButtonText: data?.submitButtonText || "Submit",
    successMessage: data?.successMessage || "Thank you! Your response has been submitted successfully.",
    privacyNotice: data?.privacyNotice ?? "",
    layoutWidth: data?.layoutWidth || "standard",
  };

  const updateRoot = <K extends keyof FormSectionData>(field: K, val: FormSectionData[K]) => {
    onChange({ ...safeData, [field]: val });
  };

  // Add Field (Enforce max 50 fields per form)
  const handleAddField = (type: FormFieldType) => {
    if (safeData.fields.length >= 50) {
      alert("Maximum limit of 50 fields per form reached.");
      setShowAddFieldMenu(false);
      return;
    }
    const isChoiceType = type === "dropdown" || type === "single_choice" || type === "multiple_choice";
    const defaultOptions: FormFieldOption[] = isChoiceType
      ? [
          { id: generateOptionId(), label: "Option 1", value: "option_1" },
          { id: generateOptionId(), label: "Option 2", value: "option_2" },
        ]
      : [];

    const defaultLabels: Record<FormFieldType, string> = {
      short_text: "Full Name",
      email: "Email Address",
      phone: "Phone Number",
      paragraph: "Your Message",
      dropdown: "Select Category",
      single_choice: "Choose One",
      multiple_choice: "Select Applicable Items",
      checkbox: "I agree to the terms and privacy notice",
    };

    const newField: FormField = {
      id: generateFieldId(),
      type,
      label: defaultLabels[type] || "Question",
      placeholder:
        type === "short_text"
          ? "e.g. John Doe"
          : type === "email"
          ? "name@example.com"
          : type === "phone"
          ? "+1 (555) 000-0000"
          : type === "paragraph"
          ? "Please describe your inquiry in detail..."
          : undefined,
      description: "",
      required: type === "email" || type === "short_text",
      options: isChoiceType ? defaultOptions : undefined,
    };

    updateRoot("fields", [...safeData.fields, newField]);
    setShowAddFieldMenu(false);
  };

  // Update Field
  const handleUpdateField = (index: number, updatedField: FormField) => {
    const next = [...safeData.fields];
    next[index] = updatedField;
    updateRoot("fields", next);
  };

  // Duplicate Field
  const handleDuplicateField = (index: number) => {
    if (safeData.fields.length >= 50) {
      alert("Maximum limit of 50 fields per form reached.");
      return;
    }
    const original = safeData.fields[index];
    const duplicated: FormField = {
      ...JSON.parse(JSON.stringify(original)),
      id: generateFieldId(),
      label: `${original.label} (Copy)`,
    };
    if (duplicated.options) {
      duplicated.options = duplicated.options.map((opt) => ({
        ...opt,
        id: generateOptionId(),
      }));
    }
    const next = [...safeData.fields];
    next.splice(index + 1, 0, duplicated);
    updateRoot("fields", next);
  };

  // Remove Field
  const handleRemoveField = (index: number) => {
    const next = safeData.fields.filter((_, i) => i !== index);
    updateRoot("fields", next);
  };

  // Move Field
  const handleMoveField = (index: number, direction: "up" | "down") => {
    const targetIdx = direction === "up" ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= safeData.fields.length) return;
    const next = [...safeData.fields];
    const [moved] = next.splice(index, 1);
    next.splice(targetIdx, 0, moved);
    updateRoot("fields", next);
  };

  // Handle Option Changes for Choice Fields
  const handleAddOption = (fieldIndex: number) => {
    const field = safeData.fields[fieldIndex];
    const options = field.options || [];
    if (options.length >= 50) {
      alert("Maximum limit of 50 options per choice field reached.");
      return;
    }
    const count = options.length + 1;
    const newOption: FormFieldOption = {
      id: generateOptionId(),
      label: `Option ${count}`,
      value: `option_${count}`,
    };
    handleUpdateField(fieldIndex, {
      ...field,
      options: [...options, newOption],
    });
  };

  const handleUpdateOption = (fieldIndex: number, optionIndex: number, label: string) => {
    const field = safeData.fields[fieldIndex];
    const options = [...(field.options || [])];
    const slugValue = label
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "") || `opt_${optionIndex + 1}`;
    options[optionIndex] = {
      ...options[optionIndex],
      label,
      value: slugValue,
    };
    handleUpdateField(fieldIndex, { ...field, options });
  };

  const handleRemoveOption = (fieldIndex: number, optionIndex: number) => {
    const field = safeData.fields[fieldIndex];
    const options = (field.options || []).filter((_, i) => i !== optionIndex);
    handleUpdateField(fieldIndex, { ...field, options });
  };

  const handleMoveOption = (fieldIndex: number, optionIndex: number, direction: "up" | "down") => {
    const field = safeData.fields[fieldIndex];
    const options = [...(field.options || [])];
    const targetIdx = direction === "up" ? optionIndex - 1 : optionIndex + 1;
    if (targetIdx < 0 || targetIdx >= options.length) return;
    const [moved] = options.splice(optionIndex, 1);
    options.splice(targetIdx, 0, moved);
    handleUpdateField(fieldIndex, { ...field, options });
  };

  // Switch Field Type safely
  const handleChangeFieldType = (fieldIndex: number, newType: FormFieldType) => {
    const field = safeData.fields[fieldIndex];
    const isNewChoice = newType === "dropdown" || newType === "single_choice" || newType === "multiple_choice";
    let options = field.options;

    if (isNewChoice && (!options || options.length === 0)) {
      options = [
        { id: generateOptionId(), label: "Option 1", value: "option_1" },
        { id: generateOptionId(), label: "Option 2", value: "option_2" },
      ];
    } else if (!isNewChoice) {
      options = undefined;
    }

    handleUpdateField(fieldIndex, {
      ...field,
      type: newType,
      options,
    });
  };

  return (
    <div className="space-y-6">
      {/* Header bar: Form Identifier, View Responses link, and Mode Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-zinc-200">
        <div className="flex items-center gap-2.5 flex-wrap">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            Form Key:
          </span>
          <code className="text-xs font-mono bg-zinc-100 text-zinc-800 px-2 py-0.5 rounded border border-zinc-200">
            {safeData.formKey}
          </code>
          <Link
            href={adminRoute(`/form-submissions?formKey=${encodeURIComponent(safeData.formKey)}`)}
            target="_blank"
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-800 transition-colors ml-2"
          >
            <ExternalLink size={13} />
            <span>View Responses</span>
          </Link>
        </div>

        {/* Tab Switcher: Editor vs Live Preview */}
        <div className="inline-flex items-center p-0.5 bg-zinc-100 rounded-lg border border-zinc-200 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setActiveTab("editor")}
            className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-md transition-all ${
              activeTab === "editor"
                ? "bg-white text-zinc-900 shadow-sm"
                : "text-zinc-600 hover:text-zinc-900"
            }`}
          >
            <Sliders size={13} />
            <span>Form Builder</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab("preview");
              setPreviewSubmitted(false);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-md transition-all ${
              activeTab === "preview"
                ? "bg-white text-zinc-900 shadow-sm"
                : "text-zinc-600 hover:text-zinc-900"
            }`}
          >
            <Eye size={13} />
            <span>Live Preview</span>
          </button>
        </div>
      </div>

      {activeTab === "preview" ? (
        /* ═══════════════════════════════════════════════════════════════════
         * LIVE FORM PREVIEW
         * ═══════════════════════════════════════════════════════════════════ */
        <div className="space-y-4">
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg flex items-center justify-between text-xs text-amber-900">
            <div className="flex items-center gap-2">
              <Eye size={15} className="text-amber-600 shrink-0" />
              <span>
                <strong>PREVIEW MODE</strong> — Real-time interactive layout preview. Submissions in preview mode are never recorded to the database.
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setPreviewValues({});
                setPreviewSubmitted(false);
              }}
              className="text-[11px] underline font-semibold text-amber-800 hover:text-amber-950 shrink-0"
            >
              Reset Inputs
            </button>
          </div>

          <div
            className={`mx-auto bg-white p-6 sm:p-8 rounded-xl border border-zinc-200 shadow-sm ${
              safeData.layoutWidth === "compact" ? "max-w-xl" : "max-w-3xl"
            }`}
          >
            {/* Form Title & Description */}
            {(safeData.title || safeData.description) && (
              <div className="mb-6 border-b border-zinc-100 pb-5">
                {safeData.title && (
                  <h3 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-900">
                    {safeData.title}
                  </h3>
                )}
                {safeData.description && (
                  <p className="text-sm text-zinc-600 mt-1.5 leading-relaxed">
                    {safeData.description}
                  </p>
                )}
              </div>
            )}

            {previewSubmitted ? (
              <div className="p-6 bg-emerald-50 border border-emerald-200 rounded-xl text-center space-y-3">
                <CheckCircle2 size={36} className="mx-auto text-emerald-600" />
                <h4 className="text-base font-bold text-emerald-950">Submission Succeeded (Preview)</h4>
                <p className="text-sm text-emerald-800 max-w-md mx-auto leading-relaxed">
                  {safeData.successMessage}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setPreviewSubmitted(false);
                    setPreviewValues({});
                  }}
                  className="inline-flex items-center px-3.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-100 hover:bg-emerald-200 rounded-lg transition-colors mt-2"
                >
                  Submit Another Response (Preview)
                </button>
              </div>
            ) : safeData.fields.length === 0 ? (
              <div className="py-12 text-center text-zinc-400 text-sm space-y-2">
                <HelpCircle size={32} className="mx-auto text-zinc-300" />
                <p>No fields configured. Switch back to Form Builder to add fields.</p>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  // Verify required fields in preview
                  for (const f of safeData.fields) {
                    if (f.required) {
                      const v = previewValues[f.id];
                      if (v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0) || (f.type === "checkbox" && !v)) {
                        alert(`Please complete required field: "${f.label}"`);
                        return;
                      }
                    }
                  }
                  setPreviewSubmitted(true);
                }}
                className="space-y-5"
              >
                {safeData.fields.map((field, idx) => {
                  const val = previewValues[field.id];
                  return (
                    <div key={field.id || idx} className="space-y-1.5">
                      <label className="block text-xs font-semibold text-zinc-800">
                        {field.label}
                        {field.required && <span className="text-red-500 ml-1 font-bold">*</span>}
                      </label>

                      {field.description && (
                        <p className="text-[11px] text-zinc-500">{field.description}</p>
                      )}

                      {/* Field Type Specific Controls */}
                      {field.type === "short_text" && (
                        <input
                          type="text"
                          value={val || ""}
                          placeholder={field.placeholder || ""}
                          onChange={(e) => setPreviewValues({ ...previewValues, [field.id]: e.target.value })}
                          className="w-full px-3 py-2 text-xs border border-zinc-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-black"
                        />
                      )}

                      {field.type === "email" && (
                        <input
                          type="email"
                          value={val || ""}
                          placeholder={field.placeholder || "name@example.com"}
                          onChange={(e) => setPreviewValues({ ...previewValues, [field.id]: e.target.value })}
                          className="w-full px-3 py-2 text-xs border border-zinc-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-black"
                        />
                      )}

                      {field.type === "phone" && (
                        <input
                          type="tel"
                          value={val || ""}
                          placeholder={field.placeholder || "+1 (555) 000-0000"}
                          onChange={(e) => setPreviewValues({ ...previewValues, [field.id]: e.target.value })}
                          className="w-full px-3 py-2 text-xs border border-zinc-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-black"
                        />
                      )}

                      {field.type === "paragraph" && (
                        <textarea
                          rows={3}
                          value={val || ""}
                          placeholder={field.placeholder || "Enter details..."}
                          onChange={(e) => setPreviewValues({ ...previewValues, [field.id]: e.target.value })}
                          className="w-full px-3 py-2 text-xs border border-zinc-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-black resize-y"
                        />
                      )}

                      {field.type === "dropdown" && (
                        <select
                          value={val || ""}
                          onChange={(e) => setPreviewValues({ ...previewValues, [field.id]: e.target.value })}
                          className="w-full px-3 py-2 text-xs border border-zinc-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-black bg-white"
                        >
                          <option value="">-- Select an option --</option>
                          {(field.options || []).map((opt) => (
                            <option key={opt.id} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      )}

                      {field.type === "single_choice" && (
                        <div className="space-y-2 pt-1">
                          {(field.options || []).map((opt) => (
                            <label key={opt.id} className="flex items-center gap-2 cursor-pointer text-xs text-zinc-700">
                              <input
                                type="radio"
                                name={`preview_${field.id}`}
                                value={opt.value}
                                checked={val === opt.value}
                                onChange={() => setPreviewValues({ ...previewValues, [field.id]: opt.value })}
                                className="h-3.5 w-3.5 text-black border-zinc-300 focus:ring-black"
                              />
                              <span>{opt.label}</span>
                            </label>
                          ))}
                        </div>
                      )}

                      {field.type === "multiple_choice" && (
                        <div className="space-y-2 pt-1">
                          {(field.options || []).map((opt) => {
                            const currentArr = Array.isArray(val) ? val : [];
                            const isChecked = currentArr.includes(opt.value);
                            return (
                              <label key={opt.id} className="flex items-center gap-2 cursor-pointer text-xs text-zinc-700">
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setPreviewValues({ ...previewValues, [field.id]: [...currentArr, opt.value] });
                                    } else {
                                      setPreviewValues({
                                        ...previewValues,
                                        [field.id]: currentArr.filter((x: string) => x !== opt.value),
                                      });
                                    }
                                  }}
                                  className="h-3.5 w-3.5 rounded text-black border-zinc-300 focus:ring-black"
                                />
                                <span>{opt.label}</span>
                              </label>
                            );
                          })}
                        </div>
                      )}

                      {field.type === "checkbox" && (
                        <label className="flex items-start gap-2 cursor-pointer text-xs text-zinc-700 pt-1">
                          <input
                            type="checkbox"
                            checked={!!val}
                            onChange={(e) => setPreviewValues({ ...previewValues, [field.id]: e.target.checked })}
                            className="h-3.5 w-3.5 mt-0.5 rounded text-black border-zinc-300 focus:ring-black"
                          />
                          <span>{field.label}</span>
                        </label>
                      )}
                    </div>
                  );
                })}

                {/* Submit button */}
                <div className="pt-3">
                  <button
                    type="submit"
                    className="w-full sm:w-auto px-6 py-2.5 text-xs font-semibold text-white bg-black hover:bg-zinc-800 rounded-lg shadow-sm transition-colors cursor-pointer"
                  >
                    {safeData.submitButtonText || "Submit"}
                  </button>
                </div>

                {/* Privacy Notice */}
                {safeData.privacyNotice && (
                  <p className="text-[11px] text-zinc-500 pt-1 border-t border-zinc-100">
                    {safeData.privacyNotice}
                  </p>
                )}
              </form>
            )}
          </div>
        </div>
      ) : (
        /* ═══════════════════════════════════════════════════════════════════
         * FORM BUILDER / CONFIGURATION EDITOR
         * ═══════════════════════════════════════════════════════════════════ */
        <div className="space-y-6">
          {/* Basic Form Details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-zinc-50/70 p-4 rounded-xl border border-zinc-200">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-700 mb-1">
                Form Title (Optional)
              </label>
              <input
                type="text"
                value={safeData.title || ""}
                onChange={(e) => updateRoot("title", e.target.value)}
                maxLength={255}
                placeholder="e.g. Wholesale Inquiry Form"
                className="w-full px-3 py-2 text-xs bg-white border border-zinc-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-black"
              />
              <p className="text-[11px] text-zinc-500 mt-1">
                Public title displayed at the top of the form on storefront.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-700 mb-1">
                Form Description (Optional)
              </label>
              <textarea
                rows={2}
                value={safeData.description || ""}
                onChange={(e) => updateRoot("description", e.target.value)}
                maxLength={1000}
                placeholder="e.g. Complete the form below and our wholesale department will follow up within 24 hours."
                className="w-full px-3 py-2 text-xs bg-white border border-zinc-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-black resize-y"
              />
              <p className="text-[11px] text-zinc-500 mt-1">
                Instructional text or introductory guidance for customers.
              </p>
            </div>
          </div>

          {/* Form Fields Header + Add Field Button */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-800">
                  Form Fields ({safeData.fields.length})
                </h4>
                <p className="text-[11px] text-zinc-500">
                  Configure questions, input types, validation rules, and choice lists.
                </p>
              </div>

              {/* Add Field Dropdown */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowAddFieldMenu(!showAddFieldMenu)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-black hover:bg-zinc-800 rounded-lg shadow-sm transition-colors"
                >
                  <Plus size={14} />
                  <span>Add Field</span>
                  <ChevronDown size={13} className={`transition-transform ${showAddFieldMenu ? "rotate-180" : ""}`} />
                </button>

                {showAddFieldMenu && (
                  <div className="absolute right-0 top-full mt-2 w-64 bg-white rounded-xl shadow-xl border border-zinc-200 p-2 z-30 space-y-1">
                    <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                      Choose Field Type
                    </div>
                    {(Object.keys(FIELD_TYPE_CONFIG) as FormFieldType[]).map((type) => {
                      const cfg = FIELD_TYPE_CONFIG[type];
                      const Icon = cfg.icon;
                      return (
                        <button
                          key={type}
                          type="button"
                          onClick={() => handleAddField(type)}
                          className="w-full flex items-start gap-2.5 p-2 rounded-lg hover:bg-zinc-50 transition-colors text-left"
                        >
                          <div className="w-7 h-7 rounded-md bg-zinc-100 flex items-center justify-center shrink-0 text-zinc-700 mt-0.5">
                            <Icon size={14} />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-zinc-900">{cfg.label}</div>
                            <div className="text-[10px] text-zinc-500 line-clamp-1">{cfg.description}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Field Cards */}
            {safeData.fields.length === 0 ? (
              <div className="text-center py-12 px-4 border-2 border-dashed border-zinc-200 rounded-xl bg-zinc-50/50">
                <HelpCircle size={32} className="mx-auto text-zinc-400 mb-2" />
                <h5 className="text-xs font-semibold text-zinc-800">No form fields yet.</h5>
                <p className="text-xs text-zinc-500 max-w-sm mx-auto mt-1 mb-4">
                  Add your first field to start building your form.
                </p>
                <button
                  type="button"
                  onClick={() => handleAddField("short_text")}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-black rounded-lg hover:bg-zinc-800"
                >
                  <Plus size={13} />
                  <span>Add First Field</span>
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {safeData.fields.map((field, index) => {
                  const cfg = FIELD_TYPE_CONFIG[field.type] || FIELD_TYPE_CONFIG.short_text;
                  const Icon = cfg.icon;
                  const isChoice =
                    field.type === "dropdown" ||
                    field.type === "single_choice" ||
                    field.type === "multiple_choice";

                  return (
                    <div
                      key={field.id || index}
                      className="bg-white rounded-xl border border-zinc-200 p-4 shadow-sm hover:border-zinc-300 transition-all space-y-3"
                    >
                      {/* Top bar of field card: Drag/Position, Label indicator, Actions */}
                      <div className="flex items-center justify-between gap-3 pb-2 border-b border-zinc-100">
                        <div className="flex items-center gap-2">
                          <span className="w-5 h-5 rounded-full bg-zinc-100 text-zinc-700 text-[11px] font-bold flex items-center justify-center">
                            {index + 1}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <Icon size={14} className="text-zinc-500" />
                            <span className="text-xs font-bold text-zinc-900 truncate max-w-xs sm:max-w-md">
                              {field.label || "Untitled Field"}
                            </span>
                            {field.required && (
                              <span className="text-[10px] uppercase font-bold text-red-600 bg-red-50 px-1.5 py-0.2 rounded border border-red-200">
                                Required
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Controls: Move Up, Move Down, Duplicate, Delete */}
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={index === 0}
                            onClick={() => handleMoveField(index, "up")}
                            className="p-1 text-zinc-400 hover:text-zinc-700 disabled:opacity-30 disabled:hover:text-zinc-400 rounded hover:bg-zinc-100"
                            title="Move Up"
                          >
                            <ArrowUp size={14} />
                          </button>
                          <button
                            type="button"
                            disabled={index === safeData.fields.length - 1}
                            onClick={() => handleMoveField(index, "down")}
                            className="p-1 text-zinc-400 hover:text-zinc-700 disabled:opacity-30 disabled:hover:text-zinc-400 rounded hover:bg-zinc-100"
                            title="Move Down"
                          >
                            <ArrowDown size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDuplicateField(index)}
                            className="p-1 text-zinc-400 hover:text-zinc-700 rounded hover:bg-zinc-100 ml-1"
                            title="Duplicate Field"
                          >
                            <Copy size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveField(index)}
                            className="p-1 text-zinc-400 hover:text-red-600 rounded hover:bg-red-50"
                            title="Delete Field"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>

                      {/* Main Field Config Inputs */}
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
                        {/* Field Label */}
                        <div className="sm:col-span-6">
                          <label className="block text-[11px] font-semibold text-zinc-700 mb-1">
                            Field Label / Question
                          </label>
                          <input
                            type="text"
                            value={field.label}
                            onChange={(e) => handleUpdateField(index, { ...field, label: e.target.value })}
                            maxLength={150}
                            placeholder="e.g. Full Name"
                            className="w-full px-2.5 py-1.5 text-xs border border-zinc-200 rounded-md focus:outline-none focus:ring-1 focus:ring-black"
                          />
                        </div>

                        {/* Field Type Selector */}
                        <div className="sm:col-span-4">
                          <label className="block text-[11px] font-semibold text-zinc-700 mb-1">
                            Field Type
                          </label>
                          <select
                            value={field.type}
                            onChange={(e) => handleChangeFieldType(index, e.target.value as FormFieldType)}
                            className="w-full px-2.5 py-1.5 text-xs border border-zinc-200 rounded-md focus:outline-none focus:ring-1 focus:ring-black bg-white"
                          >
                            {(Object.keys(FIELD_TYPE_CONFIG) as FormFieldType[]).map((t) => (
                              <option key={t} value={t}>
                                {FIELD_TYPE_CONFIG[t].label}
                              </option>
                            ))}
                          </select>
                        </div>

                        {/* Required Toggle */}
                        <div className="sm:col-span-2 pt-5">
                          <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={field.required}
                              onChange={(e) => handleUpdateField(index, { ...field, required: e.target.checked })}
                              className="h-4 w-4 rounded text-black border-zinc-300 focus:ring-black"
                            />
                            <span className="text-xs font-semibold text-zinc-800">Required</span>
                          </label>
                        </div>

                        {/* Placeholder (for text types) */}
                        {field.type !== "checkbox" && (
                          <div className="sm:col-span-6">
                            <label className="block text-[11px] font-semibold text-zinc-700 mb-1">
                              Placeholder Text (Optional)
                            </label>
                            <input
                              type="text"
                              value={field.placeholder || ""}
                              onChange={(e) => handleUpdateField(index, { ...field, placeholder: e.target.value })}
                              maxLength={250}
                              placeholder={
                                field.type === "paragraph"
                                  ? "e.g. Please provide your order quantities and specifications..."
                                  : "e.g. Enter value..."
                              }
                              className="w-full px-2.5 py-1.5 text-xs border border-zinc-200 rounded-md focus:outline-none focus:ring-1 focus:ring-black"
                            />
                          </div>
                        )}

                        {/* Description / Help text */}
                        <div className={field.type === "checkbox" ? "sm:col-span-12" : "sm:col-span-6"}>
                          <label className="block text-[11px] font-semibold text-zinc-700 mb-1">
                            Help Text / Description (Optional)
                          </label>
                          <input
                            type="text"
                            value={field.description || ""}
                            onChange={(e) => handleUpdateField(index, { ...field, description: e.target.value })}
                            maxLength={500}
                            placeholder="Help text shown directly below the label"
                            className="w-full px-2.5 py-1.5 text-xs border border-zinc-200 rounded-md focus:outline-none focus:ring-1 focus:ring-black"
                          />
                        </div>
                      </div>

                      {/* Choice Options Editor (for Dropdown, Single Choice, Multiple Choice) */}
                      {isChoice && (
                        <div className="pt-2 border-t border-zinc-100 space-y-2 bg-zinc-50/50 p-3 rounded-lg">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-semibold text-zinc-700 uppercase tracking-wider">
                              Options ({field.options?.length || 0})
                            </span>
                            <button
                              type="button"
                              onClick={() => handleAddOption(index)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-900 hover:text-black"
                            >
                              <Plus size={12} />
                              <span>Add Option</span>
                            </button>
                          </div>

                          <div className="space-y-1.5">
                            {(field.options || []).map((opt, optIdx) => (
                              <div key={opt.id || optIdx} className="flex items-center gap-2">
                                <span className="text-[11px] text-zinc-400 w-4 text-center">
                                  {optIdx + 1}.
                                </span>
                                <input
                                  type="text"
                                  value={opt.label}
                                  onChange={(e) => handleUpdateOption(index, optIdx, e.target.value)}
                                  maxLength={200}
                                  placeholder={`Option ${optIdx + 1}`}
                                  className="flex-1 px-2.5 py-1 text-xs bg-white border border-zinc-200 rounded focus:outline-none focus:ring-1 focus:ring-black"
                                />
                                <div className="flex items-center gap-0.5">
                                  <button
                                    type="button"
                                    disabled={optIdx === 0}
                                    onClick={() => handleMoveOption(index, optIdx, "up")}
                                    className="p-1 text-zinc-400 hover:text-zinc-700 disabled:opacity-30 rounded"
                                    title="Move option up"
                                  >
                                    <ArrowUp size={12} />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={optIdx === (field.options?.length || 0) - 1}
                                    onClick={() => handleMoveOption(index, optIdx, "down")}
                                    className="p-1 text-zinc-400 hover:text-zinc-700 disabled:opacity-30 rounded"
                                    title="Move option down"
                                  >
                                    <ArrowDown size={12} />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={(field.options?.length || 0) <= 1}
                                    onClick={() => handleRemoveOption(index, optIdx)}
                                    className="p-1 text-zinc-400 hover:text-red-600 disabled:opacity-30 rounded"
                                    title="Remove option"
                                  >
                                    <Trash2 size={12} />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Form Presentation & Submission Settings */}
          <div className="space-y-4 pt-4 border-t border-zinc-200">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-800">
              Form Presentation & Response Settings
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Submit Button Text */}
              <div>
                <label className="block text-[11px] font-semibold text-zinc-700 mb-1">
                  Submit Button Text
                </label>
                <input
                  type="text"
                  value={safeData.submitButtonText || "Submit"}
                  onChange={(e) => updateRoot("submitButtonText", e.target.value)}
                  maxLength={100}
                  placeholder="Submit"
                  className="w-full px-3 py-2 text-xs border border-zinc-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-black"
                />
              </div>

              {/* Form Layout Width */}
              <div>
                <label className="block text-[11px] font-semibold text-zinc-700 mb-1">
                  Layout Width
                </label>
                <select
                  value={safeData.layoutWidth || "standard"}
                  onChange={(e) => updateRoot("layoutWidth", e.target.value as "standard" | "compact")}
                  className="w-full px-3 py-2 text-xs border border-zinc-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-black bg-white"
                >
                  <option value="standard">Standard Width (Wide, up to 768px)</option>
                  <option value="compact">Compact Width (Narrower, up to 576px)</option>
                </select>
              </div>

              {/* Success Message */}
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-zinc-700 mb-1">
                  Success Message (Shown after successful submission)
                </label>
                <textarea
                  rows={2}
                  value={safeData.successMessage || ""}
                  onChange={(e) => updateRoot("successMessage", e.target.value)}
                  maxLength={1000}
                  placeholder="Thank you! Your response has been submitted successfully."
                  className="w-full px-3 py-2 text-xs border border-zinc-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-black resize-y"
                />
              </div>

              {/* Privacy Notice */}
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-zinc-700 mb-1">
                  Privacy Notice / Footer Note (Optional)
                </label>
                <input
                  type="text"
                  value={safeData.privacyNotice || ""}
                  onChange={(e) => updateRoot("privacyNotice", e.target.value)}
                  maxLength={500}
                  placeholder="e.g. Your information will only be used to respond to your inquiry and will never be shared."
                  className="w-full px-3 py-2 text-xs border border-zinc-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-black"
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

