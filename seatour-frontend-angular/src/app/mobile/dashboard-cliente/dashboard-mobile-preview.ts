import { ChangeDetectionStrategy, Component } from '@angular/core';
import { DashboardMobile } from './dashboard-mobile';

/** Presentación visual aislada: inert impide navegación, clics y acciones de perfil. */
@Component({
  selector: 'app-dashboard-mobile-preview',
  standalone: true,
  imports: [DashboardMobile],
  template: '<app-dashboard-mobile inert />',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class DashboardMobilePreviewComponent {}
