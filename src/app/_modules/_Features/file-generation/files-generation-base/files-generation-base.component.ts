import { CommonModule } from '@angular/common';
import { Component, Inject, ViewChild   } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators        } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatListModule } from '@angular/material/list';
import { MatPaginatorModule } from '@angular/material/paginator';
import { MatTableModule } from '@angular/material/table';
import { MatTabsModule } from '@angular/material/tabs';
import { ActivatedRoute, RouterModule                 } from '@angular/router';
import { NgbAlertModule, NgbHighlight, NgbModule, NgbPaginationModule } from '@ng-bootstrap/ng-bootstrap';
import { NgChartsModule } from 'ng2-charts';
import { BehaviorSubject                } from 'rxjs';
import { BaseComponent                  } from 'src/app/_components/base/base.component';
import { PAGE_TITLE_LOG                 } from 'src/app/_models/common';
import { _languageName, SearchCriteria  } from 'src/app/_models/entity.model';
import { ConfigService                  } from 'src/app/_services/__Utils/ConfigService/config.service';
import { SpeechService                  } from 'src/app/_services/__Utils/SpeechService/speech.service';
import { BackendService                 } from 'src/app/_services/BackendService/backend.service';
import { SharedModule } from '../../../shared/shared.module';

@Component({
    selector: 'app-files-generation-base',
    templateUrl: './files-generation-base.component.html',
    styleUrl: './files-generation-base.component.css',
    imports: [
      SharedModule,
      CommonModule,
      NgChartsModule,
      RouterModule,
      FormsModule,
      ReactiveFormsModule,
      MatInputModule,
      MatListModule,
      MatTableModule,
      MatPaginatorModule,
      MatTabsModule,
      MatFormFieldModule,
      MatTableModule,   // If your components use tables
      MatInputModule,   // If they use inputs
      NgbModule,        // If they use Bootstrap components
      NgChartsModule,    // Since you have a ChartComponent!
      NgbPaginationModule,
      NgbAlertModule,
    ],
})
export class FilesGenerationBaseComponent extends BaseComponent  {


    //
    constructor(  public formBuilder                                       : FormBuilder,
                  public override configService                            : ConfigService,
                  public override backendService                           : BackendService,
                  public override route                                    : ActivatedRoute,
                  public override speechService                            : SpeechService,
                  @Inject(PAGE_TITLE_LOG) public override PAGE_TITLE_LOG   : string
             )
  {
       //
       super(   configService,
                backendService,
                route,
                speechService,
                PAGE_TITLE_LOG
       )
    }


}
