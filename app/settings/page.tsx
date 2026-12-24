import { connection } from "next/server";
import type { ReactNode } from "react";
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { getPreferences } from "../../lib/db";
import {
  arrangementLabels, countries, criterionLabels, currencies, seniorityLabels, type Criterion, type Importance,
} from "../../lib/preferences";
import { Dashboard } from "../dashboard";
import { SettingsForm } from "./settings-form";

const choiceClass = "size-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const selectClass = "h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:text-sm";

function Choices({ type, name, options, selected }: {
  type: "checkbox" | "radio";
  name: string;
  options: Record<string, string>;
  selected: readonly string[];
}) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1">
      {Object.entries(options).map(([value, label]) => (
        <FieldLabel key={value} className="min-h-8 cursor-pointer items-center pointer-coarse:min-h-11">
          <input type={type} name={name} value={value} defaultChecked={selected.includes(value)} className={choiceClass} />
          {label}
        </FieldLabel>
      ))}
    </div>
  );
}

function CriterionFields({ criterion, importance = "preferred", children }: {
  criterion: Criterion;
  importance?: Importance;
  children: ReactNode;
}) {
  return (
    <FieldSet className="min-w-0 gap-3 border-t px-4 py-5 sm:px-6">
      <FieldLegend className="float-left mb-0 font-semibold">{criterionLabels[criterion]}</FieldLegend>
      <FieldGroup className="clear-both gap-3 sm:grid sm:grid-cols-[minmax(0,1fr)_12.5rem] sm:items-start sm:gap-6">
        <div className="min-w-0">{children}</div>
        <FieldSet className="min-w-0 gap-0">
          <FieldLegend variant="label" className="mb-0 text-muted-foreground">Importance</FieldLegend>
          <Choices
            type="radio"
            name={`${criterion}-importance`}
            options={{ required: "Required", preferred: "Preferred" }}
            selected={[importance]}
          />
        </FieldSet>
      </FieldGroup>
    </FieldSet>
  );
}

export default async function Settings() {
  await connection();
  const { role, seniority, compensation, location, arrangement } = await getPreferences();

  return (
    <Dashboard title="Settings" intro="Tell Prowler what matters in your next role. Leave a criterion blank to skip it.">
      <SettingsForm>
        <div className="px-4 py-5 sm:px-6">
          <h2 className="text-lg font-semibold">Search Preferences</h2>
          <p className="mt-1 max-w-prose text-sm/6 text-muted-foreground">
            A conflict with a <strong className="font-medium text-foreground">Required</strong> criterion
            moves the role to Screened out. <strong className="font-medium text-foreground">Preferred</strong> criteria
            help assess fit. Missing information is marked Unresolved.
          </p>
        </div>
        <CriterionFields criterion="role" importance={role?.importance}>
          <Field>
            <FieldLabel htmlFor="role">Target roles</FieldLabel>
            <Textarea id="role" name="role" rows={2} defaultValue={role?.value.join(", ")} aria-describedby="role-help" />
            <FieldDescription id="role-help">Separate roles with commas, such as Product Engineer, Design Engineer.</FieldDescription>
          </Field>
        </CriterionFields>

        <CriterionFields criterion="seniority" importance={seniority?.importance}>
          <Choices type="checkbox" name="seniority" options={seniorityLabels} selected={seniority?.value ?? []} />
        </CriterionFields>

        <CriterionFields criterion="compensation" importance={compensation?.importance}>
          <FieldGroup className="grid grid-cols-[minmax(0,1fr)_6rem] items-end gap-3">
            <Field>
              <FieldLabel htmlFor="compensation">Minimum annual base pay</FieldLabel>
              <Input
                id="compensation"
                name="compensation"
                type="number"
                inputMode="numeric"
                min={1}
                max={1_000_000_000}
                step={1}
                defaultValue={compensation?.value.minimum}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="currency">Currency</FieldLabel>
              <select id="currency" name="currency" defaultValue={compensation?.value.currency ?? "USD"} className={selectClass}>
                {currencies.map((currency) => <option key={currency}>{currency}</option>)}
              </select>
            </Field>
          </FieldGroup>
        </CriterionFields>

        <CriterionFields criterion="location" importance={location?.importance}>
          <Field className="max-w-sm">
            <FieldLabel htmlFor="location">Country you will work from</FieldLabel>
            <select id="location" name="location" defaultValue={location?.value ?? ""} className={selectClass}>
              <option value="">No preference</option>
              {countries.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
            </select>
          </Field>
        </CriterionFields>

        <CriterionFields criterion="arrangement" importance={arrangement?.importance}>
          <Choices type="checkbox" name="arrangement" options={arrangementLabels} selected={arrangement?.value ?? []} />
        </CriterionFields>
      </SettingsForm>
    </Dashboard>
  );
}
