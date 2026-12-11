import { Injectable } from '@angular/core';
import { Routes, TitleStrategy } from '@angular/router';

/** The element must never rename the host page's tab. */
@Injectable()
export class NoTitleStrategy extends TitleStrategy {
  override updateTitle(): void {}
}

const templateEditor = () => import('./templates/template-editor.component').then((m) => m.TemplateEditorComponent);
const wizard = () => import('./wizard/form-wizard.component').then((m) => m.FormWizardComponent);

export const adminRoutes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'forms' },
  { path: 'forms', loadComponent: () => import('./forms-list.component').then((m) => m.FormsListComponent) },
  { path: 'forms/new', loadComponent: wizard },
  { path: 'forms/:id/edit', loadComponent: wizard },
  { path: 'forms/:id/view', loadComponent: () => import('./form-details.component').then((m) => m.FormDetailsComponent) },
  { path: 'templates', loadComponent: () => import('./templates/templates-list.component').then((m) => m.TemplatesListComponent) },
  { path: 'templates/new', loadComponent: templateEditor },
  { path: 'templates/:id/edit', loadComponent: templateEditor },
  { path: '**', redirectTo: 'forms' },
];
