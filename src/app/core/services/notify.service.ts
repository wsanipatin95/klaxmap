import { Injectable, inject } from '@angular/core';
import { FeedbackRegistro } from '../feedback/feedback-registro';
import { toast } from 'ngx-sonner';

@Injectable({ providedIn: 'root' })
export class NotifyService {
  private registro = inject(FeedbackRegistro);

  success(summary: string, detail?: string) {
    this.registro.marcar();
    toast.success(summary, {
      description: detail,
    });
  }

  info(summary: string, detail?: string) {
    this.registro.marcar();
    toast.info(summary, {
      description: detail,
    });
  }

  warn(summary: string, detail?: string) {
    this.registro.marcar();
    toast.warning(summary, {
      description: detail,
    });
  }

  error(summary: string, detail?: string) {
    this.registro.marcar();
    toast.error(summary, {
      description: detail,
    });
  }

  loading(summary: string, detail?: string) {
    this.registro.marcar();
    toast.loading(summary, {
      description: detail,
    });
  }
}
