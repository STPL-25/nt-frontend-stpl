import React from 'react';
import { Download, ExternalLink, FileText } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { previewKind } from './agreementDetailsModel';

export interface PreviewDoc { url: string; name: string; sub?: string }

/**
 * Reads a document on the screen (a PDF or a picture) instead of sending the approver to another tab. `url` is the already-authenticated
 * file link (getAuthFileUrl). A file type the browser cannot show inline gets an "Open in new tab" instead.
 */
const DocumentPreviewDialog: React.FC<{ doc: PreviewDoc | null; onClose: () => void }> = ({ doc, onClose }) => {
  const kind = doc ? previewKind(doc.url) : 'other';
  const btn = 'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-muted';
  return (
    <Dialog open={!!doc} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="flex h-[92vh] w-[calc(100%-1rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl" data-testid="document-preview">
        <DialogHeader className="flex-row items-center justify-between gap-3 space-y-0 border-b bg-muted/40 px-4 py-3 pr-12 text-left">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><FileText className="h-4 w-4" /></span>
            <div className="min-w-0">
              <DialogTitle className="truncate text-sm font-semibold">{doc?.name ?? 'Document'}</DialogTitle>
              <DialogDescription className="truncate text-xs">{doc?.sub || 'Document'}</DialogDescription>
            </div>
          </div>
          {doc && (
            <div className="flex shrink-0 items-center gap-2">
              <a href={doc.url} target="_blank" rel="noopener noreferrer" className={btn}><ExternalLink className="h-3 w-3" />Open</a>
              <a href={doc.url} download={doc.name} target="_blank" rel="noopener noreferrer" className={btn}><Download className="h-3 w-3" />Save</a>
            </div>
          )}
        </DialogHeader>
        <div className="min-h-0 flex-1 bg-muted/30">
          {doc && kind === 'image' && (
            <div className="flex h-full items-center justify-center overflow-auto p-4"><img src={doc.url} alt={doc.name} className="max-h-full max-w-full rounded-lg object-contain shadow-md" /></div>
          )}
          {doc && kind === 'pdf' && <iframe src={doc.url} title={doc.name} className="h-full w-full border-0" allow="fullscreen" />}
          {doc && kind === 'other' && (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center text-muted-foreground">
              <FileText className="h-14 w-14 text-muted-foreground/30" />
              <p className="font-medium text-foreground">This file cannot be shown here</p>
              <p className="text-sm">Open it in a new tab, or save it.</p>
              <a href={doc.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground hover:bg-primary/90"><ExternalLink className="h-4 w-4" />Open in new tab</a>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default DocumentPreviewDialog;
