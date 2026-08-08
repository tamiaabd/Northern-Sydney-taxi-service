"use client";

import {
  FileText,
  Globe2,
  ImageIcon,
  Newspaper,
  Plus,
  Save,
  Settings2,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { doc, onSnapshot, serverTimestamp, setDoc } from "firebase/firestore";
import type { Firestore } from "firebase/firestore";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  COMPANY_CONTENT_COLLECTION,
  COMPANY_CONTENT_DOCUMENT_ID,
  cloneCompanyContent,
  defaultCompanyContent,
  normalizeCompanyContent,
  type CompanyArticle,
  type CompanyContent,
  type CompanyHeroContent,
  type CompanyInfoRow,
  type CompanyLegalPageKey,
  type CompanyProcessStep,
  type CompanySectionIntro,
  type CompanyService,
  type CompanyWebsiteContent,
  type EditableContentSection,
  type EditablePageContent,
  type ProcessIcon,
  type ServiceIcon,
} from "@/features/company-content/content";
import { cn } from "@/lib/utils";

type ContentPanel = "website" | "services" | "articles" | CompanyLegalPageKey;

const contentPanels: { value: ContentPanel; label: string; icon: typeof Globe2 }[] = [
  { value: "website", label: "Website", icon: Globe2 },
  { value: "services", label: "Services", icon: Settings2 },
  { value: "articles", label: "Articles", icon: Newspaper },
  { value: "about", label: "About", icon: ImageIcon },
  { value: "privacy", label: "Privacy", icon: FileText },
  { value: "terms", label: "Terms", icon: FileText },
  { value: "fare", label: "Fare policy", icon: FileText },
  { value: "payment", label: "Payment policy", icon: FileText },
  { value: "cookies", label: "Cookie policy", icon: FileText },
  { value: "refund", label: "Refund policy", icon: FileText },
  { value: "cancellation", label: "Cancellation policy", icon: FileText },
  { value: "driverBehaviour", label: "Driver report", icon: FileText },
];

const serviceIconOptions: ServiceIcon[] = [
  "airport",
  "fare",
  "route",
  "dispatch",
  "passengers",
  "local",
  "maxi",
  "accessible",
  "corporate",
];

const processIconOptions: ProcessIcon[] = ["route", "calendar", "check"];

function createId(prefix: string) {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `${prefix}-${crypto.randomUUID()}`;
  }

  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function todayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

interface AdminContentEditorProps {
  db: Firestore;
}

export function AdminContentEditor({ db }: AdminContentEditorProps) {
  const [activePanel, setActivePanel] = useState<ContentPanel>("website");
  const [draft, setDraft] = useState<CompanyContent | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const contentRef = useMemo(
    () => doc(db, COMPANY_CONTENT_COLLECTION, COMPANY_CONTENT_DOCUMENT_ID),
    [db],
  );

  useEffect(() => {
    return onSnapshot(
      contentRef,
      (snapshot) => {
        setDraft(snapshot.exists() ? normalizeCompanyContent(snapshot.data()) : cloneCompanyContent(defaultCompanyContent));
        setIsLoading(false);
        setError(null);
      },
      (snapshotError) => {
        setDraft(cloneCompanyContent(defaultCompanyContent));
        setIsLoading(false);
        setError(snapshotError.message);
      },
    );
  }, [contentRef]);

  function updateDraft(updater: (current: CompanyContent) => CompanyContent) {
    setSaveMessage(null);
    setDraft((current) => (current ? updater(current) : current));
  }

  function updateWebsite(updater: (website: CompanyWebsiteContent) => CompanyWebsiteContent) {
    updateDraft((current) => ({
      ...current,
      website: updater(current.website),
    }));
  }

  function updateHero(field: keyof CompanyHeroContent, value: string) {
    updateWebsite((website) => ({
      ...website,
      hero: {
        ...website.hero,
        [field]: value,
      },
    }));
  }

  function updateInfoRow(index: number, patch: Partial<CompanyInfoRow>) {
    updateWebsite((website) => ({
      ...website,
      infoRows: website.infoRows.map((row, rowIndex) =>
        rowIndex === index ? { ...row, ...patch } : row,
      ),
    }));
  }

  function addInfoRow() {
    updateWebsite((website) => ({
      ...website,
      infoRows: [
        ...website.infoRows,
        {
          id: createId("info"),
          label: "New detail",
          value: "Add detail text",
        },
      ],
    }));
  }

  function removeInfoRow(index: number) {
    updateWebsite((website) => ({
      ...website,
      infoRows: website.infoRows.filter((_, rowIndex) => rowIndex !== index),
    }));
  }

  function updateServicesIntro(field: keyof CompanySectionIntro, value: string) {
    updateWebsite((website) => ({
      ...website,
      servicesIntro: {
        ...website.servicesIntro,
        [field]: value,
      },
    }));
  }

  function updateService(index: number, patch: Partial<CompanyService>) {
    updateWebsite((website) => ({
      ...website,
      services: website.services.map((service, serviceIndex) =>
        serviceIndex === index ? { ...service, ...patch } : service,
      ),
    }));
  }

  function addService() {
    updateWebsite((website) => ({
      ...website,
      services: [
        ...website.services,
        {
          id: createId("service"),
          title: "New service",
          eyebrow: "Service",
          description: "Add service description.",
          metric: "Service note",
          icon: "route",
          published: true,
        },
      ],
    }));
  }

  function removeService(index: number) {
    updateWebsite((website) => ({
      ...website,
      services: website.services.filter((_, serviceIndex) => serviceIndex !== index),
    }));
  }

  function updateProcessStep(index: number, patch: Partial<CompanyProcessStep>) {
    updateWebsite((website) => ({
      ...website,
      processSteps: website.processSteps.map((step, stepIndex) =>
        stepIndex === index ? { ...step, ...patch } : step,
      ),
    }));
  }

  function addProcessStep() {
    updateWebsite((website) => ({
      ...website,
      processSteps: [
        ...website.processSteps,
        {
          id: createId("step"),
          icon: "check",
          label: String(website.processSteps.length + 1),
          title: "New step",
          text: "Add step text.",
        },
      ],
    }));
  }

  function removeProcessStep(index: number) {
    updateWebsite((website) => ({
      ...website,
      processSteps: website.processSteps.filter((_, stepIndex) => stepIndex !== index),
    }));
  }

  function updateArticlesIntro(field: keyof CompanySectionIntro, value: string) {
    updateWebsite((website) => ({
      ...website,
      articlesIntro: {
        ...website.articlesIntro,
        [field]: value,
      },
    }));
  }

  function updateArticle(index: number, patch: Partial<CompanyArticle>) {
    updateWebsite((website) => ({
      ...website,
      articles: website.articles.map((article, articleIndex) =>
        articleIndex === index ? { ...article, ...patch } : article,
      ),
    }));
  }

  function addArticle() {
    updateWebsite((website) => ({
      ...website,
      articles: [
        {
          id: createId("article"),
          title: "New article",
          category: "Planning",
          date: todayIsoDate(),
          readTime: "2 min read",
          excerpt: "Add a short article summary.",
          body: "Write the article body here.",
          published: false,
        },
        ...website.articles,
      ],
    }));
  }

  function removeArticle(index: number) {
    updateWebsite((website) => ({
      ...website,
      articles: website.articles.filter((_, articleIndex) => articleIndex !== index),
    }));
  }

  function updateFooterText(value: string) {
    updateWebsite((website) => ({
      ...website,
      footerText: value,
    }));
  }

  function updatePage(
    pageKey: CompanyLegalPageKey,
    updater: (page: EditablePageContent) => EditablePageContent,
  ) {
    updateDraft((current) => ({
      ...current,
      pages: {
        ...current.pages,
        [pageKey]: updater(current.pages[pageKey]),
      },
    }));
  }

  function updatePageField(pageKey: CompanyLegalPageKey, patch: Partial<EditablePageContent>) {
    updatePage(pageKey, (page) => ({
      ...page,
      ...patch,
    }));
  }

  function updatePageSection(
    pageKey: CompanyLegalPageKey,
    index: number,
    patch: Partial<EditableContentSection>,
  ) {
    updatePage(pageKey, (page) => ({
      ...page,
      sections: page.sections.map((section, sectionIndex) =>
        sectionIndex === index ? { ...section, ...patch } : section,
      ),
    }));
  }

  function addPageSection(pageKey: CompanyLegalPageKey) {
    updatePage(pageKey, (page) => ({
      ...page,
      sections: [
        ...page.sections,
        {
          id: createId(`${pageKey}-section`),
          heading: "New section",
          body: "Add section text.",
        },
      ],
    }));
  }

  function removePageSection(pageKey: CompanyLegalPageKey, index: number) {
    updatePage(pageKey, (page) => ({
      ...page,
      sections: page.sections.filter((_, sectionIndex) => sectionIndex !== index),
    }));
  }

  async function handleSave() {
    if (!draft || isSaving) {
      return;
    }

    setIsSaving(true);
    setSaveMessage(null);
    setError(null);

    try {
      await setDoc(contentRef, {
        ...draft,
        updatedAt: serverTimestamp(),
      });
      setSaveMessage("Saved");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Unable to save content.");
    } finally {
      setIsSaving(false);
    }
  }

  if (isLoading || !draft) {
    return (
      <section className="rounded-md border border-slate-200 bg-white p-5 text-sm font-semibold text-navy">
        Loading website content...
      </section>
    );
  }

  return (
    <div className="space-y-5 pb-20 lg:pb-0">
      <section className="rounded-md border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-xs font-bold uppercase text-slate-500">Website editor</p>
            <h2 className="mt-1 text-xl font-bold text-navy">Editable website text</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {saveMessage && (
              <span className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-bold text-emerald-900">
                {saveMessage}
              </span>
            )}
            <Button type="button" onClick={handleSave} disabled={isSaving}>
              <Save className="h-4 w-4" aria-hidden="true" />
              {isSaving ? "Saving..." : "Save changes"}
            </Button>
          </div>
        </div>

        <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
          {contentPanels.map((panel) => {
            const Icon = panel.icon;
            const isActive = activePanel === panel.value;

            return (
              <button
                key={panel.value}
                type="button"
                onClick={() => setActivePanel(panel.value)}
                className={cn(
                  "inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-md border px-3 text-sm font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold",
                  isActive
                    ? "border-navy bg-navy text-white"
                    : "border-slate-200 bg-white text-slate-600 hover:border-navy/40 hover:text-navy",
                )}
                aria-pressed={isActive}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {panel.label}
              </button>
            );
          })}
        </div>
      </section>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-900">
          {error}
        </div>
      )}

      {activePanel === "website" && (
        <WebsitePanel
          content={draft.website}
          onAddInfoRow={addInfoRow}
          onAddProcessStep={addProcessStep}
          onRemoveInfoRow={removeInfoRow}
          onRemoveProcessStep={removeProcessStep}
          onUpdateArticlesIntro={updateArticlesIntro}
          onUpdateFooterText={updateFooterText}
          onUpdateHero={updateHero}
          onUpdateInfoRow={updateInfoRow}
          onUpdateProcessStep={updateProcessStep}
          onUpdateServicesIntro={updateServicesIntro}
        />
      )}

      {activePanel === "services" && (
        <ServicesPanel
          services={draft.website.services}
          onAddService={addService}
          onRemoveService={removeService}
          onUpdateService={updateService}
        />
      )}

      {activePanel === "articles" && (
        <ArticlesPanel
          articles={draft.website.articles}
          onAddArticle={addArticle}
          onRemoveArticle={removeArticle}
          onUpdateArticle={updateArticle}
        />
      )}

      {(activePanel === "about" ||
        activePanel === "privacy" ||
        activePanel === "terms" ||
        activePanel === "fare" ||
        activePanel === "payment" ||
        activePanel === "cookies" ||
        activePanel === "refund" ||
        activePanel === "cancellation" ||
        activePanel === "driverBehaviour") && (
        <PagePanel
          page={draft.pages[activePanel]}
          pageKey={activePanel}
          onAddSection={addPageSection}
          onRemoveSection={removePageSection}
          onUpdateField={updatePageField}
          onUpdateSection={updatePageSection}
        />
      )}
    </div>
  );
}

interface WebsitePanelProps {
  content: CompanyWebsiteContent;
  onAddInfoRow: () => void;
  onAddProcessStep: () => void;
  onRemoveInfoRow: (index: number) => void;
  onRemoveProcessStep: (index: number) => void;
  onUpdateArticlesIntro: (field: keyof CompanySectionIntro, value: string) => void;
  onUpdateFooterText: (value: string) => void;
  onUpdateHero: (field: keyof CompanyHeroContent, value: string) => void;
  onUpdateInfoRow: (index: number, patch: Partial<CompanyInfoRow>) => void;
  onUpdateProcessStep: (index: number, patch: Partial<CompanyProcessStep>) => void;
  onUpdateServicesIntro: (field: keyof CompanySectionIntro, value: string) => void;
}

function WebsitePanel({
  content,
  onAddInfoRow,
  onAddProcessStep,
  onRemoveInfoRow,
  onRemoveProcessStep,
  onUpdateArticlesIntro,
  onUpdateFooterText,
  onUpdateHero,
  onUpdateInfoRow,
  onUpdateProcessStep,
  onUpdateServicesIntro,
}: WebsitePanelProps) {
  return (
    <div className="grid gap-5 xl:grid-cols-[1fr_420px]">
      <section className="space-y-4 rounded-md border border-slate-200 bg-white p-4 shadow-sm">
        <PanelHeading title="Home hero" />
        <TextField
          id="hero-eyebrow"
          label="Eyebrow"
          value={content.hero.eyebrow}
          onChange={(value) => onUpdateHero("eyebrow", value)}
        />
        <TextField
          id="hero-title"
          label="Title"
          value={content.hero.title}
          onChange={(value) => onUpdateHero("title", value)}
        />
        <AreaField
          id="hero-description"
          label="Description"
          value={content.hero.description}
          onChange={(value) => onUpdateHero("description", value)}
        />
        <div className="grid gap-4 md:grid-cols-2">
          <TextField
            id="hero-primary"
            label="Primary button"
            value={content.hero.primaryActionLabel}
            onChange={(value) => onUpdateHero("primaryActionLabel", value)}
          />
          <TextField
            id="hero-secondary"
            label="Secondary button"
            value={content.hero.secondaryActionLabel}
            onChange={(value) => onUpdateHero("secondaryActionLabel", value)}
          />
        </div>
      </section>

      <section className="space-y-4 rounded-md border border-slate-200 bg-white p-4 shadow-sm">
        <PanelHeading
          title="Top details"
          actionLabel="Add detail"
          onAction={onAddInfoRow}
        />
        {content.infoRows.map((row, index) => (
          <div key={row.id} className="space-y-3 rounded-md border border-slate-200 bg-slate-50 p-3">
            <div className="flex justify-end">
              <IconButton label="Remove detail" onClick={() => onRemoveInfoRow(index)} />
            </div>
            <TextField
              id={`info-${row.id}-label`}
              label="Label"
              value={row.label}
              onChange={(value) => onUpdateInfoRow(index, { label: value })}
            />
            <TextField
              id={`info-${row.id}-value`}
              label="Value"
              value={row.value}
              onChange={(value) => onUpdateInfoRow(index, { value })}
            />
          </div>
        ))}
      </section>

      <section className="space-y-4 rounded-md border border-slate-200 bg-white p-4 shadow-sm">
        <PanelHeading title="Services intro" />
        <TextField
          id="services-eyebrow"
          label="Eyebrow"
          value={content.servicesIntro.eyebrow}
          onChange={(value) => onUpdateServicesIntro("eyebrow", value)}
        />
        <TextField
          id="services-title"
          label="Title"
          value={content.servicesIntro.title}
          onChange={(value) => onUpdateServicesIntro("title", value)}
        />
        <AreaField
          id="services-description"
          label="Description"
          value={content.servicesIntro.description}
          onChange={(value) => onUpdateServicesIntro("description", value)}
        />
      </section>

      <section className="space-y-4 rounded-md border border-slate-200 bg-white p-4 shadow-sm">
        <PanelHeading
          title="Process steps"
          actionLabel="Add step"
          onAction={onAddProcessStep}
        />
        {content.processSteps.map((step, index) => (
          <div key={step.id} className="space-y-3 rounded-md border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-center justify-between gap-3">
              <SelectField
                id={`step-${step.id}-icon`}
                label="Icon"
                value={step.icon}
                options={processIconOptions}
                onChange={(value) => onUpdateProcessStep(index, { icon: value as ProcessIcon })}
              />
              <IconButton label="Remove step" onClick={() => onRemoveProcessStep(index)} />
            </div>
            <div className="grid gap-3 md:grid-cols-[100px_1fr]">
              <TextField
                id={`step-${step.id}-label`}
                label="Label"
                value={step.label}
                onChange={(value) => onUpdateProcessStep(index, { label: value })}
              />
              <TextField
                id={`step-${step.id}-title`}
                label="Title"
                value={step.title}
                onChange={(value) => onUpdateProcessStep(index, { title: value })}
              />
            </div>
            <AreaField
              id={`step-${step.id}-text`}
              label="Text"
              value={step.text}
              onChange={(value) => onUpdateProcessStep(index, { text: value })}
            />
          </div>
        ))}
      </section>

      <section className="space-y-4 rounded-md border border-slate-200 bg-white p-4 shadow-sm xl:col-span-2">
        <PanelHeading title="Articles intro and footer" />
        <div className="grid gap-4 lg:grid-cols-3">
          <TextField
            id="articles-eyebrow"
            label="Eyebrow"
            value={content.articlesIntro.eyebrow}
            onChange={(value) => onUpdateArticlesIntro("eyebrow", value)}
          />
          <TextField
            id="articles-title"
            label="Title"
            value={content.articlesIntro.title}
            onChange={(value) => onUpdateArticlesIntro("title", value)}
          />
          <TextField
            id="articles-description"
            label="Description"
            value={content.articlesIntro.description}
            onChange={(value) => onUpdateArticlesIntro("description", value)}
          />
        </div>
        <AreaField
          id="footer-text"
          label="Footer text"
          value={content.footerText}
          onChange={onUpdateFooterText}
        />
      </section>
    </div>
  );
}

interface ServicesPanelProps {
  services: CompanyService[];
  onAddService: () => void;
  onRemoveService: (index: number) => void;
  onUpdateService: (index: number, patch: Partial<CompanyService>) => void;
}

function ServicesPanel({
  services,
  onAddService,
  onRemoveService,
  onUpdateService,
}: ServicesPanelProps) {
  return (
    <section className="space-y-4 rounded-md border border-slate-200 bg-white p-4 shadow-sm">
      <PanelHeading title="Services" actionLabel="Add service" onAction={onAddService} />
      <div className="grid gap-4 lg:grid-cols-2">
        {services.map((service, index) => (
          <div key={service.id} className="space-y-3 rounded-md border border-slate-200 bg-slate-50 p-4">
            <div className="flex items-center justify-between gap-3">
              <SwitchRow
                checked={service.published}
                label="Published"
                onCheckedChange={(checked) => onUpdateService(index, { published: checked })}
              />
              <IconButton label="Remove service" onClick={() => onRemoveService(index)} />
            </div>
            <SelectField
              id={`service-${service.id}-icon`}
              label="Icon"
              value={service.icon}
              options={serviceIconOptions}
              onChange={(value) => onUpdateService(index, { icon: value as ServiceIcon })}
            />
            <TextField
              id={`service-${service.id}-eyebrow`}
              label="Eyebrow"
              value={service.eyebrow}
              onChange={(value) => onUpdateService(index, { eyebrow: value })}
            />
            <TextField
              id={`service-${service.id}-title`}
              label="Title"
              value={service.title}
              onChange={(value) => onUpdateService(index, { title: value })}
            />
            <AreaField
              id={`service-${service.id}-description`}
              label="Description"
              value={service.description}
              onChange={(value) => onUpdateService(index, { description: value })}
            />
            <TextField
              id={`service-${service.id}-metric`}
              label="Metric"
              value={service.metric}
              onChange={(value) => onUpdateService(index, { metric: value })}
            />
          </div>
        ))}
      </div>
    </section>
  );
}

interface ArticlesPanelProps {
  articles: CompanyArticle[];
  onAddArticle: () => void;
  onRemoveArticle: (index: number) => void;
  onUpdateArticle: (index: number, patch: Partial<CompanyArticle>) => void;
}

function ArticlesPanel({
  articles,
  onAddArticle,
  onRemoveArticle,
  onUpdateArticle,
}: ArticlesPanelProps) {
  return (
    <section className="space-y-4 rounded-md border border-slate-200 bg-white p-4 shadow-sm">
      <PanelHeading title="Articles" actionLabel="Add article" onAction={onAddArticle} />
      <div className="grid gap-4">
        {articles.map((article, index) => (
          <div key={article.id} className="space-y-3 rounded-md border border-slate-200 bg-slate-50 p-4">
            <div className="flex items-center justify-between gap-3">
              <SwitchRow
                checked={article.published}
                label="Published"
                onCheckedChange={(checked) => onUpdateArticle(index, { published: checked })}
              />
              <IconButton label="Remove article" onClick={() => onRemoveArticle(index)} />
            </div>
            <div className="grid gap-3 lg:grid-cols-[1fr_180px_180px_140px]">
              <TextField
                id={`article-${article.id}-title`}
                label="Title"
                value={article.title}
                onChange={(value) => onUpdateArticle(index, { title: value })}
              />
              <TextField
                id={`article-${article.id}-category`}
                label="Category"
                value={article.category}
                onChange={(value) => onUpdateArticle(index, { category: value })}
              />
              <TextField
                id={`article-${article.id}-date`}
                label="Date"
                type="date"
                value={article.date}
                onChange={(value) => onUpdateArticle(index, { date: value })}
              />
              <TextField
                id={`article-${article.id}-read-time`}
                label="Read time"
                value={article.readTime}
                onChange={(value) => onUpdateArticle(index, { readTime: value })}
              />
            </div>
            <AreaField
              id={`article-${article.id}-excerpt`}
              label="Excerpt"
              value={article.excerpt}
              onChange={(value) => onUpdateArticle(index, { excerpt: value })}
            />
            <AreaField
              id={`article-${article.id}-body`}
              label="Article body"
              value={article.body}
              minHeightClassName="min-h-56"
              onChange={(value) => onUpdateArticle(index, { body: value })}
            />
          </div>
        ))}
      </div>
    </section>
  );
}

interface PagePanelProps {
  page: EditablePageContent;
  pageKey: CompanyLegalPageKey;
  onAddSection: (pageKey: CompanyLegalPageKey) => void;
  onRemoveSection: (pageKey: CompanyLegalPageKey, index: number) => void;
  onUpdateField: (pageKey: CompanyLegalPageKey, patch: Partial<EditablePageContent>) => void;
  onUpdateSection: (
    pageKey: CompanyLegalPageKey,
    index: number,
    patch: Partial<EditableContentSection>,
  ) => void;
}

function PagePanel({
  page,
  pageKey,
  onAddSection,
  onRemoveSection,
  onUpdateField,
  onUpdateSection,
}: PagePanelProps) {
  return (
    <section className="space-y-4 rounded-md border border-slate-200 bg-white p-4 shadow-sm">
      <PanelHeading
        title={`${page.title} page`}
        actionLabel="Add section"
        onAction={() => onAddSection(pageKey)}
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <TextField
          id={`${pageKey}-title`}
          label="Page title"
          value={page.title}
          onChange={(value) => onUpdateField(pageKey, { title: value })}
        />
        <TextField
          id={`${pageKey}-eyebrow`}
          label="Eyebrow"
          value={page.eyebrow}
          onChange={(value) => onUpdateField(pageKey, { eyebrow: value })}
        />
        <TextField
          id={`${pageKey}-updated`}
          label="Updated"
          value={page.updated}
          onChange={(value) => onUpdateField(pageKey, { updated: value })}
        />
      </div>

      {pageKey === "about" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <TextField
            id="about-image-url"
            label="Picture URL"
            value={page.imageUrl}
            onChange={(value) => onUpdateField(pageKey, { imageUrl: value })}
          />
          <TextField
            id="about-image-alt"
            label="Picture alt text"
            value={page.imageAlt}
            onChange={(value) => onUpdateField(pageKey, { imageAlt: value })}
          />
        </div>
      )}

      <div className="grid gap-4">
        {page.sections.map((section, index) => (
          <div key={section.id} className="space-y-3 rounded-md border border-slate-200 bg-slate-50 p-4">
            <div className="flex justify-end">
              <IconButton label="Remove section" onClick={() => onRemoveSection(pageKey, index)} />
            </div>
            <TextField
              id={`${pageKey}-${section.id}-heading`}
              label="Section heading"
              value={section.heading}
              onChange={(value) => onUpdateSection(pageKey, index, { heading: value })}
            />
            <AreaField
              id={`${pageKey}-${section.id}-body`}
              label="Section body"
              value={section.body}
              minHeightClassName="min-h-52"
              onChange={(value) => onUpdateSection(pageKey, index, { body: value })}
            />
          </div>
        ))}
      </div>
    </section>
  );
}

interface PanelHeadingProps {
  actionLabel?: string;
  onAction?: () => void;
  title: string;
}

function PanelHeading({ actionLabel, onAction, title }: PanelHeadingProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h3 className="text-lg font-bold text-navy">{title}</h3>
      {actionLabel && onAction && (
        <Button type="button" variant="outline" size="sm" onClick={onAction}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          {actionLabel}
        </Button>
      )}
    </div>
  );
}

interface TextFieldProps {
  id: string;
  label: string;
  onChange: (value: string) => void;
  type?: string;
  value: string;
}

function TextField({ id, label, onChange, type = "text", value }: TextFieldProps) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

interface AreaFieldProps {
  id: string;
  label: string;
  minHeightClassName?: string;
  onChange: (value: string) => void;
  value: string;
}

function AreaField({
  id,
  label,
  minHeightClassName = "min-h-32",
  onChange,
  value,
}: AreaFieldProps) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Textarea
        id={id}
        className={minHeightClassName}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

interface SelectFieldProps {
  id: string;
  label: string;
  onChange: (value: string) => void;
  options: readonly string[];
  value: string;
}

function SelectField({ id, label, onChange, options, value }: SelectFieldProps) {
  return (
    <div className="grid min-w-36 gap-2">
      <Label htmlFor={id}>{label}</Label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="flex h-11 w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-950 shadow-sm outline-none transition focus:border-navy focus:ring-2 focus:ring-navy/15"
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </div>
  );
}

interface SwitchRowProps {
  checked: boolean;
  label: string;
  onCheckedChange: (checked: boolean) => void;
}

function SwitchRow({ checked, label, onCheckedChange }: SwitchRowProps) {
  return (
    <label className="inline-flex items-center gap-2 text-sm font-bold text-navy">
      <Switch checked={checked} onCheckedChange={onCheckedChange} />
      {label}
    </label>
  );
}

interface IconButtonProps {
  label: string;
  onClick: () => void;
}

function IconButton({ label, onClick }: IconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-red-200 bg-white text-red-800 transition hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
    >
      <Trash2 className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}
