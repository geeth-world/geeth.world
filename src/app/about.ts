import { inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';

export const SUFFIX = ' · geeth.world';

/** Sets the title and description of a page. Call it in the constructor of the page. */
export function about(title: string, description: string): void {
  inject(Title).setTitle(title);
  inject(Meta).updateTag({ name: 'description', content: description });
}
