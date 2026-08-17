import {
  ChartLineUp,
  FileText,
  Trash,
  type Icon,
} from '@phosphor-icons/react'
import type { PromptTemplate } from '@gadgets/workshop-shared/api'

type TaskSuggestion = {
  id: string
  label: string
  description: string
  prompt: string
  icon: Icon
}

// 役員2名で日常的に使う事務作業を優先する。選択時は自動送信せず、編集できる状態で入力欄へ入れる。
const BUILT_IN_TEMPLATES: TaskSuggestion[] = [
  {
    id: 'missing-evidence',
    label: '証憑漏れを確認する',
    description: '今月の取引から領収書・請求書の不足を探す',
    icon: FileText,
    prompt:
      '【証憑不足対応リスト】\n対象月：今月\n\n取引と証憑を確認して、証憑が不足している可能性があるものを優先順に一覧化してください。各項目に日付、取引先、金額、足りない証憑、確認理由、次の対応を含め、完成したMarkdown文書として回答してください。外部データは変更しないでください。',
  },
  {
    id: 'monthly-accounting',
    label: '月次経理を確認する',
    description: '取引・証憑・支払いを月単位でまとめる',
    icon: ChartLineUp,
    prompt:
      '【月次経理チェック】\n対象月：今月\n\n対象月の取引、証憑、支払い状況を確認し、概要、要対応事項、確認待ち、翌月への申し送りを整理してください。重要度と次の行動が分かる完成したMarkdown文書として回答し、外部データは変更しないでください。',
  },
]

function SuggestionRow({
  icon,
  label,
  description,
  onClick,
  disabled = false,
}: {
  icon: React.ReactNode
  label: string
  description: string
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="press group flex w-full cursor-pointer items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-kumo-tint"
    >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-kumo-fill text-kumo-subtle transition-colors group-hover:text-kumo-default">
          {icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] leading-[18px] font-medium tracking-[-0.25px] text-kumo-default">
            {label}
          </span>
          <span className="block truncate text-[12px] leading-4 tracking-[-0.2px] text-kumo-subtle">
            {description}
          </span>
        </span>
    </button>
  )
}

export default function HomeTaskSuggestions({
  onPick,
  templates = [],
  onDeleteTemplate,
}: {
  onPick: (prompt: string) => void
  templates?: PromptTemplate[]
  onDeleteTemplate?: (id: string) => void
}) {
  return (
    <section aria-label="タスクの例" className="flex flex-col gap-1">
      <h3 className="px-1 pb-1 text-[12px] font-medium uppercase tracking-[0.06em] text-kumo-inactive">
        AIに相談する例
      </h3>
      <ul className="flex flex-col gap-0.5">
        {templates.map((template) => (
          <li key={template.id} className="group flex items-center gap-1">
            <div className="min-w-0 flex-1">
              <SuggestionRow
                icon={<FileText size={16} />}
                label={template.title}
                description="保存したテンプレート"
                onClick={() => onPick(template.prompt)}
              />
            </div>
            {onDeleteTemplate && (
              <button
                type="button"
                onClick={() => onDeleteTemplate(template.id)}
                className="mr-1 rounded-lg p-2 text-kumo-inactive opacity-0 transition-opacity hover:bg-kumo-tint hover:text-kumo-danger group-hover:opacity-100 focus-visible:opacity-100"
                aria-label={`${template.title}を削除`}
              >
                <Trash size={14} />
              </button>
            )}
          </li>
        ))}
        {BUILT_IN_TEMPLATES.map((suggestion) => (
          <li key={suggestion.id}>
            <SuggestionRow
              icon={<suggestion.icon size={16} />}
              label={suggestion.label}
              description={suggestion.description}
              onClick={() => onPick(suggestion.prompt)}
            />
          </li>
        ))}
      </ul>
    </section>
  )
}
