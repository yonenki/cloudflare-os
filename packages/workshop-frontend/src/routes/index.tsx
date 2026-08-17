import { useState, useEffect, useRef, useCallback } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useKumoToastManager } from "@cloudflare/kumo";
import { ChatInput } from "../ChatInterface";
import HomeTaskSuggestions from "../components/AppShell/HomeTaskSuggestions";
import { useAuthenticatedApi } from "../AuthContext";
import { RpcStub } from "capnweb";
import {
  Overseer,
  AiChatAuthorInfo,
  CapsuleSpecifier,
  ChatAttachmentHandle,
  MessageFormatRef,
  PromptTemplate,
  SlashCommandRequest,
  BoardRemunerationWorkflowAction,
  BoardRemunerationWorkflowView,
} from "@gadgets/workshop-shared/api";
import {
  getStoredSelectedModel,
  persistSelectedModel,
} from "../modelSelection";
import { useDocumentTitle } from "../useDocumentTitle";
import { homePromptFromSearch } from "../homePrompt";

type HomeSearch = { prompt?: string };

export const Route = createFileRoute("/")({
  component: HomePage,
  validateSearch: (search: Record<string, unknown>): HomeSearch => ({
    prompt: homePromptFromSearch(search.prompt),
  }),
});

// The Home page is the operating dashboard. Deterministic company workflows are primary; creating
// an AI chat is an explicitly secondary action.
function HomePage() {
  return <HomePageContent prompt={Route.useSearch().prompt} />;
}

export function HomePageContent({ prompt }: HomeSearch) {
  useDocumentTitle("Home");

  const { authenticatedApi } = useAuthenticatedApi();
  const navigate = useNavigate();
  const toasts = useKumoToastManager();

  const [models, setModels] = useState<AiChatAuthorInfo[]>([]);
  const [selectedModel, setSelectedModel] = useState<string | null>(null);
  const [promptTemplates, setPromptTemplates] = useState<PromptTemplate[]>([]);
  const [showAiConsultation, setShowAiConsultation] = useState(Boolean(prompt));
  const [boardRemunerationRunning, setBoardRemunerationRunning] = useState(false);
  const [boardRemunerationError, setBoardRemunerationError] = useState(false);
  const [boardRemuneration, setBoardRemuneration] =
    useState<BoardRemunerationWorkflowView | null>(null);
  // Bumped each time a task suggestion is picked; the composer re-seeds its text off the nonce.
  const [seed, setSeed] = useState<{ text: string; nonce: number }>({ text: "", nonce: 0 });

  useEffect(() => {
    if (!prompt) return;
    setShowAiConsultation(true);
    setSeed((previous) => ({ text: prompt, nonce: previous.nonce + 1 }));
    navigate({ to: "/", search: {}, replace: true });
  }, [navigate, prompt]);

  useEffect(() => {
    if (!showAiConsultation) return;
    let cancelled = false;
    authenticatedApi
      .listModels()
      .then((list) => {
        if (cancelled) return;
        setModels(list);
        setSelectedModel(getStoredSelectedModel(list));
      })
      .catch((err) => {
        console.error("Failed to fetch models:", err);
        toasts.add({ title: "Couldn't load AI models", variant: "error" });
      });
    return () => {
      cancelled = true;
    };
  }, [authenticatedApi, showAiConsultation]);

  useEffect(() => {
    if (!showAiConsultation) return;
    let cancelled = false;
    authenticatedApi.listPromptTemplates()
      .then((templates) => {
        if (!cancelled) setPromptTemplates(templates);
      })
      .catch((err) => console.error("Failed to fetch prompt templates:", err));
    return () => { cancelled = true; };
  }, [authenticatedApi, showAiConsultation]);

  const handleModelChange = useCallback((value: string | null) => {
    setSelectedModel(value);
    persistSelectedModel(value);
  }, []);

  // Pre-create a provisional gadget as soon as the user starts interacting, so that navigation
  // after submit is instant. Same pattern as before — disposed on unmount if never consumed.
  const provisionalOverseerRef = useRef<{ stub: RpcStub<Overseer> } | null>(null);
  const boardRemunerationAutoLoadedRef = useRef(false);

  const ensureProvisionalGadget = useCallback(() => {
    if (!provisionalOverseerRef.current) {
      const overseer = authenticatedApi.newGadget();
      provisionalOverseerRef.current = { stub: overseer };
    }
  }, [authenticatedApi]);

  useEffect(() => {
    return () => {
      provisionalOverseerRef.current?.stub[Symbol.dispose]();
      provisionalOverseerRef.current = null;
    };
  }, []);

  const handleSend = useCallback(
    async (
      message: string | SlashCommandRequest,
      modelId: string | null,
      capsules?: CapsuleSpecifier[],
      attachments?: ChatAttachmentHandle[],
      formats?: MessageFormatRef[],
    ) => {
      try {
        ensureProvisionalGadget();
        const overseer = provisionalOverseerRef.current!.stub;
        // Pipeline both independent calls in one batch, but settle both before releasing the stub.
        const [chat, {id}] = await Promise.all([
          overseer.newChat(message, modelId, capsules, attachments, formats),
          overseer.getMetadata(),
        ]);
        provisionalOverseerRef.current?.stub[Symbol.dispose]();
        provisionalOverseerRef.current = null;
        // Open the conversation we just started.
        navigate({ to: "/workspace/$id", params: { id }, search: { chat } });
      } catch (err) {
        console.error("Failed to create gadget:", err);
        // A retry reuses the provisional gadget while the draft contains gadget-scoped references.
        if (!attachments?.length && !capsules?.length) {
          provisionalOverseerRef.current?.stub[Symbol.dispose]();
          provisionalOverseerRef.current = null;
        }
        toasts.add({ title: "Failed to create workspace", variant: "error" });
        throw err;
      }
    },
    [ensureProvisionalGadget, navigate, toasts],
  );

  const getOverseer = useCallback((): RpcStub<Overseer> => {
    ensureProvisionalGadget();
    return provisionalOverseerRef.current!.stub;
  }, [ensureProvisionalGadget]);

  const createCapsuleGatekeeper = useCallback(
    (accountId: number, url: string) => {
      ensureProvisionalGadget();
      return provisionalOverseerRef.current!.stub.newGatekeeper(accountId, url);
    },
    [ensureProvisionalGadget],
  );

  const runBoardRemuneration = useCallback(async (
    action: BoardRemunerationWorkflowAction = "refresh",
  ) => {
    setBoardRemunerationRunning(true);
    setBoardRemunerationError(false);
    try {
      setBoardRemuneration(await authenticatedApi.runBoardRemunerationWorkflow(action));
    } catch (err) {
      console.error("Failed to run board-remuneration workflow:", err);
      setBoardRemunerationError(true);
      toasts.add({ title: "役員報酬の処理状況を確認できませんでした。", variant: "error" });
    } finally {
      setBoardRemunerationRunning(false);
    }
  }, [authenticatedApi, toasts]);

  useEffect(() => {
    if (boardRemunerationAutoLoadedRef.current) return;
    boardRemunerationAutoLoadedRef.current = true;
    void runBoardRemuneration();
  }, [runBoardRemuneration]);

  return (
    <div className="flex min-h-full w-full flex-col items-center justify-start px-4 pb-16 pt-8 sm:px-8 sm:pt-12">
      <div className="flex w-full max-w-3xl flex-col items-stretch gap-6">
        <header>
          <p className="text-[12px] font-medium uppercase tracking-[0.08em] text-kumo-inactive">
            Looooooom
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-kumo-default sm:text-3xl">
            今日やること
          </h1>
          <p className="mt-2 text-[14px] leading-5 text-kumo-subtle">
            状況を自動確認し、いま必要な操作だけを表示します。
          </p>
        </header>

        {boardRemuneration ? (
          <BoardRemunerationPanel
            workflow={boardRemuneration}
            running={boardRemunerationRunning}
            onAction={(action) => { void runBoardRemuneration(action); }}
          />
        ) : boardRemunerationError ? (
          <WorkflowLoadError onRetry={() => { void runBoardRemuneration(); }} />
        ) : (
          <WorkflowLoadingCard />
        )}

        <section className="rounded-2xl border border-kumo-line bg-kumo-base">
          <button
            type="button"
            aria-expanded={showAiConsultation}
            onClick={() => setShowAiConsultation((shown) => !shown)}
            className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left"
          >
            <span>
              <span className="block text-[14px] font-medium text-kumo-default">AIに相談</span>
              <span className="mt-0.5 block text-[12px] text-kumo-subtle">
                例外の説明、調査、文章作成などをCodexへ依頼します
              </span>
            </span>
            <span className="text-[13px] text-kumo-brand">
              {showAiConsultation ? "閉じる" : "開く"}
            </span>
          </button>

          {showAiConsultation && (
            <div className="border-t border-kumo-line px-5 pb-5 pt-5">
              <ChatInput
                createCapsuleGatekeeper={createCapsuleGatekeeper}
                getOverseer={getOverseer}
                onSend={handleSend}
                isAgentActive={false}
                models={models}
                selectedModel={selectedModel}
                onModelChange={handleModelChange}
                newChat
                offerFormats
                autoFocus={Boolean(prompt)}
                minRows={3}
                seedText={seed.text}
                seedNonce={seed.nonce}
                onTemplateSaved={(template) =>
                  setPromptTemplates((templates) => [template, ...templates])
                }
              />
              <div className="mt-5">
                <HomeTaskSuggestions
                  templates={promptTemplates}
                  onDeleteTemplate={(id) => {
                    void authenticatedApi.deletePromptTemplate(id)
                      .then(() => setPromptTemplates((templates) => templates.filter((item) => item.id !== id)))
                      .catch((err) => {
                        console.error("Failed to delete prompt template:", err);
                        toasts.add({title: "テンプレートを削除できませんでした。", variant: "error"});
                      });
                  }}
                  onPick={(suggestion) =>
                    setSeed((prev) => ({ text: suggestion, nonce: prev.nonce + 1 }))
                  }
                />
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function formatYen(amount: number | undefined): string {
  return amount === undefined ? "—" : `${amount.toLocaleString("ja-JP")}円`;
}

function BoardRemunerationPanel({
  workflow,
  running,
  onAction,
}: {
  workflow: BoardRemunerationWorkflowView;
  running: boolean;
  onAction: (action: BoardRemunerationWorkflowAction) => void;
}) {
  const primaryAction: BoardRemunerationWorkflowAction =
    workflow.stage === "waiting-bank-transfer" ? "confirm-bank-transfer" : "refresh";
  const primaryLabel = workflow.stage === "waiting-bank-transfer"
    ? "銀行振込を完了した"
    : "freeeを再確認";

  return (
    <section className="rounded-2xl border border-kumo-line bg-kumo-base p-5 shadow-sm" aria-live="polite">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-[12px] font-medium uppercase tracking-[0.06em] text-kumo-inactive">
            役員報酬ワークフロー
          </p>
          <h2 className="mt-1 text-lg font-semibold text-kumo-default">{workflow.title}</h2>
        </div>
        <WorkflowStageBadge stage={workflow.stage} />
      </div>

      <p className="mt-3 text-[14px] leading-6 text-kumo-subtle">{workflow.summary}</p>

      {workflow.statements.length > 0 && (
        <div className="mt-4 overflow-hidden rounded-xl border border-kumo-line">
          {workflow.statements.map((statement) => (
            <div key={statement.employeeId} className="flex items-center justify-between border-b border-kumo-line px-4 py-3 last:border-b-0">
              <span className="text-[13px] text-kumo-default">{statement.employeeName}</span>
              <span className="text-[13px] font-medium tabular-nums text-kumo-default">
                {formatYen(statement.transferAmount)}
              </span>
            </div>
          ))}
          <div className="flex items-center justify-between bg-kumo-tint px-4 py-3">
            <span className="text-[13px] font-medium text-kumo-default">合計</span>
            <span className="text-[13px] font-semibold tabular-nums text-kumo-default">
              {formatYen(workflow.totalTransferAmount)}
            </span>
          </div>
        </div>
      )}

      <div className="mt-4 rounded-xl bg-kumo-tint px-4 py-3">
        <p className="text-[12px] font-medium text-kumo-subtle">次にすること</p>
        <p className="mt-1 text-[13px] leading-5 text-kumo-default">{workflow.nextAction}</p>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={running}
          onClick={() => onAction(primaryAction)}
          className="press rounded-lg bg-kumo-brand px-4 py-2 text-[13px] font-medium text-white disabled:cursor-wait disabled:opacity-60"
        >
          {running ? "確認中…" : primaryLabel}
        </button>
        <a href={workflow.freeePayrollUrl} target="_blank" rel="noreferrer" className="text-[13px] text-kumo-brand hover:underline">
          freee人事労務
        </a>
        <a href={workflow.accountingDeal?.freeeUrl ?? workflow.freeeAccountingUrl} target="_blank" rel="noreferrer" className="text-[13px] text-kumo-brand hover:underline">
          freee会計
        </a>
      </div>
    </section>
  );
}

function WorkflowStageBadge({ stage }: { stage: BoardRemunerationWorkflowView["stage"] }) {
  const label = {
    "waiting-payroll-finalization": "給与確定待ち",
    "waiting-accounting-registration": "会計登録待ち",
    "waiting-bank-transfer": "振込待ち",
    "waiting-reconciliation": "消込待ち",
    "up-to-date": "完了",
  }[stage];
  return (
    <span className="shrink-0 rounded-full bg-kumo-tint px-2.5 py-1 text-[11px] font-medium text-kumo-subtle">
      {label}
    </span>
  );
}

function WorkflowLoadingCard() {
  return (
    <section className="rounded-2xl border border-kumo-line bg-kumo-base p-5" aria-live="polite">
      <p className="text-[12px] font-medium uppercase tracking-[0.06em] text-kumo-inactive">役員報酬</p>
      <div className="mt-3 h-5 w-48 animate-pulse rounded bg-kumo-elevated" />
      <div className="mt-3 h-4 w-72 max-w-full animate-pulse rounded bg-kumo-elevated" />
      <p className="mt-4 text-[12px] text-kumo-subtle">freeeの状況を確認しています…</p>
    </section>
  );
}

function WorkflowLoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <section className="rounded-2xl border border-kumo-line bg-kumo-base p-5" role="alert">
      <p className="text-[12px] font-medium uppercase tracking-[0.06em] text-kumo-inactive">役員報酬</p>
      <h2 className="mt-1 text-lg font-semibold text-kumo-default">処理状況を取得できませんでした</h2>
      <p className="mt-2 text-[13px] text-kumo-subtle">接続を確認して、もう一度読み込んでください。</p>
      <button type="button" onClick={onRetry} className="press mt-4 rounded-lg bg-kumo-brand px-4 py-2 text-[13px] font-medium text-white">
        再読み込み
      </button>
    </section>
  );
}
