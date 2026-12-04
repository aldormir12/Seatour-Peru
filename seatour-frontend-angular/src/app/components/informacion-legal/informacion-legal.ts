import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';

@Component({
  selector: 'app-informacion-legal',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './informacion-legal.html',
  styleUrl: './informacion-legal.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class InformacionLegal {
  readonly privacidad = inject(ActivatedRoute).snapshot.data['documento'] === 'privacidad';
}
