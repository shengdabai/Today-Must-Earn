import { useEffect, useMemo, useRef, useState } from 'react'
import { buildEarningsCardModel, renderEarningsCardToCanvas } from '../lib/commercial'
import type { AppSnapshot } from '../lib/types'

export function EarningsCardModal({
  snapshot,
  onClose,
}: {
  snapshot: AppSnapshot
  onClose: () => void
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [exportStatus, setExportStatus] = useState<'idle' | 'loading' | 'saved' | 'error'>('idle')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const model = useMemo(() => buildEarningsCardModel(snapshot), [snapshot])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ok = renderEarningsCardToCanvas(canvas, model)
    if (!ok) {
      setExportStatus('error')
      setErrorMessage('本地画布初始化失败，请重试。')
    }
  }, [model])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return
      if (event.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  function handleExportPng() {
    const canvas = canvasRef.current
    if (!canvas) {
      setExportStatus('error')
      setErrorMessage('战报画布尚未准备好，请重新打开。')
      return
    }
    setExportStatus('loading')
    setErrorMessage(null)
    try {
      const dataUrl = canvas.toDataURL('image/png')
      const link = document.createElement('a')
      link.href = dataUrl
      link.download = model.filename
      document.body.appendChild(link)
      link.click()
      link.remove()
      setExportStatus('saved')
    } catch (err) {
      setExportStatus('error')
      setErrorMessage(err instanceof Error ? err.message : 'PNG 导出失败，请检查本地保存权限。')
    }
  }

  return (
    <div
      className="modal-backdrop no-drag"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-card-title"
    >
      <div className="share-modal">
        <div className="row-between share-modal-header">
          <div>
            <h2 id="share-card-title" className="share-modal-title">
              📸 今日战报卡片（纯本地生成）
            </h2>
            <p className="muted text-xs mt-1">
              本地 HTML5 Canvas 绘制 · 零外部联网 · 水印 {model.watermarkText}
            </p>
          </div>
          <button
            type="button"
            className="btn ghost"
            onClick={onClose}
            aria-label="关闭战报弹窗"
          >
            关闭 (Esc)
          </button>
        </div>

        <div className="share-canvas-wrap">
          <canvas
            ref={canvasRef}
            className="share-canvas"
            aria-label={`今日已赚 ${model.headlineAmount} 战报预览`}
          />
        </div>

        {errorMessage && (
          <div role="alert" className="error-banner mt-2">
            {errorMessage}
          </div>
        )}

        {exportStatus === 'saved' && (
          <div role="status" className="good text-sm mt-2">
            ✅ 已触发本地 PNG 下载：{model.filename}
          </div>
        )}

        <div className="settings-actions">
          <button
            type="button"
            className="btn"
            onClick={handleExportPng}
            disabled={exportStatus === 'loading'}
            aria-busy={exportStatus === 'loading'}
          >
            {exportStatus === 'loading' ? '正在导出 PNG…' : '导出 PNG 战报'}
          </button>
          <button type="button" className="btn ghost" onClick={onClose}>
            取消操作
          </button>
        </div>
      </div>
    </div>
  )
}
