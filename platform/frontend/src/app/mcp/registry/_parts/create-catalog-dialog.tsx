"use client";

import type { archestraApiTypes } from "@archestra/shared";
import { ArrowLeft, Copy, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { FormDialog } from "@/components/form-dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DialogBody, DialogStickyFooter } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import {
  useCreateInternalMcpCatalogItem,
  useInternalMcpCatalog,
} from "@/lib/mcp/internal-mcp-catalog.query";
import { ArchestraCatalogTab } from "./archestra-catalog-tab";
import { McpCatalogForm } from "./mcp-catalog-form";
import type { McpCatalogFormValues } from "./mcp-catalog-form.types";
import {
  parseMcpJsonConfigToFormValues,
  transformFormToApiData,
} from "./mcp-catalog-form.utils";

type CatalogItem =
  archestraApiTypes.GetInternalMcpCatalogResponses["200"][number];

interface CreateCatalogDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (createdItem: CatalogItem) => void;
  /** When set, seeds the form for a "clone" of an existing catalog item. */
  cloneValues?: McpCatalogFormValues;
  /** Source catalog item id when cloning; persisted as the new item's `clonedFrom`. */
  clonedFrom?: string;
}

type WizardStep = "form" | "catalog-browse" | "json-paste";

export function CreateCatalogDialog({
  isOpen,
  onClose,
  onSuccess,
  cloneValues,
  clonedFrom,
}: CreateCatalogDialogProps) {
  const [step, setStep] = useState<WizardStep>("form");
  const [prefilledValues, setPrefilledValues] = useState<
    McpCatalogFormValues | undefined
  >(undefined);
  const [pastedConfig, setPastedConfig] = useState("");
  const [pasteError, setPasteError] = useState<string | null>(null);
  const createMutation = useCreateInternalMcpCatalogItem();
  const { data: catalogItems } = useInternalMcpCatalog();

  // Seed the form when opened for a clone. cloneValues is a new object per
  // clone action; the parent clears it on close so reopening via "Add Server"
  // starts blank.
  useEffect(() => {
    if (isOpen && cloneValues) {
      setPrefilledValues(cloneValues);
      setStep("form");
    }
  }, [isOpen, cloneValues]);

  const handleClose = () => {
    setStep("form");
    setPrefilledValues(undefined);
    setPastedConfig("");
    setPasteError(null);
    onClose();
  };

  const onSubmit = async (values: McpCatalogFormValues) => {
    const apiData = {
      ...transformFormToApiData(values),
      // Record clone lineage (null for a plain "Add Server").
      clonedFrom: clonedFrom ?? null,
    };
    const createdItem = await createMutation.mutateAsync(apiData);
    handleClose();
    if (createdItem) {
      onSuccess?.({ ...createdItem, toolCount: 0 });
    }
  };

  const handleSelectFromCatalog = (formValues: McpCatalogFormValues) => {
    setPrefilledValues(formValues);
    setStep("form");
  };

  const handleImportPastedConfig = () => {
    try {
      const formValues = parseMcpJsonConfigToFormValues(pastedConfig);
      setPrefilledValues(formValues);
      setPasteError(null);
      setStep("form");
    } catch (error) {
      setPasteError(
        error instanceof Error
          ? error.message
          : "Could not parse the pasted MCP config.",
      );
    }
  };

  const footer = ({ hasBlockingErrors }: { hasBlockingErrors: boolean }) => (
    <DialogStickyFooter className="mt-0">
      <Button variant="outline" onClick={handleClose} type="button">
        Cancel
      </Button>
      <Button
        type="submit"
        disabled={createMutation.isPending || hasBlockingErrors}
      >
        {createMutation.isPending ? "Adding..." : "Add Server"}
      </Button>
    </DialogStickyFooter>
  );

  const catalogButton = (
    <div className="grid gap-2 sm:grid-cols-2">
      <Button
        type="button"
        variant="outline"
        className="w-full"
        onClick={() => setStep("catalog-browse")}
      >
        <Search className="h-4 w-4" />
        Select from Online Catalog
      </Button>
      <Button
        type="button"
        variant="outline"
        className="w-full"
        onClick={() => {
          setPasteError(null);
          setStep("json-paste");
        }}
      >
        <Copy className="h-4 w-4" />
        Paste MCP JSON
      </Button>
    </div>
  );

  return (
    <FormDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) handleClose();
      }}
      title={
        step === "catalog-browse" || step === "json-paste" ? (
          <button
            type="button"
            onClick={() => setStep("form")}
            className="inline-flex items-center gap-2 text-left"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Add MCP Server to the Private Registry</span>
          </button>
        ) : (
          "Add MCP Server to the Private Registry"
        )
      }
      description={
        step === "form"
          ? "Once you add an MCP server here, it will be available for installation."
          : step === "catalog-browse"
            ? "Select a server from the online catalog to pre-fill the form."
            : "Paste a JSON MCP server config to pre-fill command, arguments, URL, and environment variables."
      }
      size="large"
    >
      {step === "form" && (
        <McpCatalogForm
          mode="create"
          onSubmit={onSubmit}
          footer={footer}
          catalogButton={catalogButton}
          notice={
            cloneValues ? (
              <Alert>
                <Copy className="h-4 w-4" />
                <AlertDescription>
                  Cloning an existing server — its configuration (including
                  secrets) is pre-filled here. Adjust anything you like, then
                  save to create a new registry entry.
                </AlertDescription>
              </Alert>
            ) : undefined
          }
          formValues={prefilledValues}
        />
      )}

      {step === "catalog-browse" && (
        <DialogBody className="pt-3">
          <ArchestraCatalogTab
            catalogItems={catalogItems}
            onSelectServer={handleSelectFromCatalog}
          />
        </DialogBody>
      )}

      {step === "json-paste" && (
        <>
          <DialogBody className="space-y-4 pt-3">
            <Textarea
              value={pastedConfig}
              onChange={(event) => {
                setPastedConfig(event.target.value);
                setPasteError(null);
              }}
              className="min-h-80 font-mono text-sm"
              placeholder={`{
  "mcpServers": {
    "github": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-github"],
      "env": {
        "GITHUB_PERSONAL_ACCESS_TOKEN": "\${input:github_token}"
      }
    }
  },
  "inputs": [
    {
      "id": "github_token",
      "type": "promptString",
      "description": "GitHub personal access token",
      "password": true
    }
  ]
}`}
            />
            {pasteError && (
              <Alert variant="destructive">
                <AlertDescription>{pasteError}</AlertDescription>
              </Alert>
            )}
          </DialogBody>
          <DialogStickyFooter className="mt-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => setStep("form")}
            >
              Back
            </Button>
            <Button
              type="button"
              onClick={handleImportPastedConfig}
              disabled={pastedConfig.trim().length === 0}
            >
              Import Config
            </Button>
          </DialogStickyFooter>
        </>
      )}
    </FormDialog>
  );
}
