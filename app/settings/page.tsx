import { connection } from "next/server";
import type { ReactNode } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
    <div className="flex flex-wrap gap-x-5 gap-y-2">
      {Object.entries(options).map(([value, label]) => (
        <FieldLabel key={value} className="items-center">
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
    <FieldSet className="min-w-0 border-t pt-5">
      <FieldLegend className="float-left mb-0 text-lg font-semibold">{criterionLabels[criterion]}</FieldLegend>
      {children}
      <Choices
        type="radio"
        name={`${criterion}-importance`}
        options={{ required: "Required", preferred: "Preferred" }}
        selected={[importance]}
      />
    </FieldSet>
  );
}

export default async function Settings() {
  await connection();
  const { role, seniority, compensation, location, arrangement } = await getPreferences();

  return (
    <Dashboard title="Settings" intro="Set your Search Preferences. Leave a criterion blank to skip it.">
      <SettingsForm>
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
          <FieldGroup className="flex-row flex-wrap gap-3">
            <Field className="w-56">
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
            <Field className="w-28">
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

      <aside aria-labelledby="importance-title" className="min-w-0">
        <Card>
          <CardHeader>
            <CardTitle><h2 id="importance-title">Required or Preferred</h2></CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <p>A confirmed conflict with a <strong>Required</strong> criterion moves the Opportunity to Screened out.</p>
            <p>A <strong>Preferred</strong> criterion never removes an Opportunity.</p>
            <p>When a posting is unclear, the criterion is marked Unresolved and the Opportunity stays in your inbox.</p>
          </CardContent>
        </Card>
      </aside>
    </Dashboard>
  );
}
