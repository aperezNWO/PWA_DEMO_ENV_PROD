import { Component, OnInit } from '@angular/core';
import { ViewChild, AfterViewInit } from '@angular/core';
import { FormBuilder, NgForm, ReactiveFormsModule } from '@angular/forms';
import { HttpEventType, HttpResponse } from '@angular/common/http';
import { ActivatedRoute } from '@angular/router';
import { Observable } from 'rxjs';
import { _languageName, ListItem } from 'src/app/_models/entity.model';
import { BaseReferenceComponent } from 'src/app/_components/base-reference/base-reference.component';
import { PdfService } from 'src/app/_services/__FileGeneration/pdf.service';
import { BackendService } from 'src/app/_services/BackendService/backend.service';
import { SpeechService } from 'src/app/_services/__Utils/SpeechService/speech.service';
import { ConfigService } from 'src/app/_services/__Utils/ConfigService/config.service';
import { SudokuService } from 'src/app/_services/__Games/SudokuService/sudoku.service';
import { PAGE_GAMES_SUDOKU, PAGE_TITLE_LOG, PAGE_TITLE_NO_SOUND } from 'src/app/_models/common';
import { CommonModule } from '@angular/common';
import { SharedModule } from 'src/app/_modules/shared/shared.module';

@Component({
  selector: 'app-sudoku',
  templateUrl: './game-sudoku.component.html',
  styleUrl: './game-sudoku.component.css',
  providers: [
    {
      provide: PAGE_TITLE_LOG,
      useValue: PAGE_GAMES_SUDOKU,
    },
  ],
  imports: [
    CommonModule,
    SharedModule,
    ReactiveFormsModule,
  ],
  standalone: true,
})
export class SudokuComponent extends BaseReferenceComponent implements OnInit, AfterViewInit {
  board: number[][] = [];

  protected tituloListadoLenguajes: string = 'Choose Backend';
  protected btnGenerateCaption: string = '[GENERATE]';
  protected btnSolveCaption: string = '[SOLVE]';
  protected tituloGenerarDesde: string = 'Genereate From';

  @ViewChild('_languajeList') _languajeList: any;
  @ViewChild('_SourceList') _sourceList: any;
  @ViewChild('_fileUpload') _fileUpload: any;
  @ViewChild('_sudoku_board') _sudoku_board: any;

  public __languajeList: _languageName[] = [];
  public __generateSourceList: ListItem[] = [];
  public _fileUploadDivHidden: boolean = true;
  public sudokuSolved: boolean = true;
  public _sudokuGenerated: string = '';

  //-------------------------------------------------
  // file upload
  //-------------------------------------------------
  selectedFiles?: FileList;
  currentFile?: File;
  progress: number = 0;
  downloadLink: string = '';

  rf_searchForm = this.formBuilder.group({});

  constructor(
    public override configService: ConfigService,
    public override backendService: BackendService,
    public override route: ActivatedRoute,
    public override speechService: SpeechService,
    public formBuilder: FormBuilder,
    public pdfEngine: PdfService,
    public _sudokuService: SudokuService,
  ) {
    super(
      configService,
      backendService,
      route,
      speechService,
      PAGE_TITLE_NO_SOUND,
    );
  }

  ngAfterViewInit(): void {}

  ngOnInit(): void {
    this.queryParams();

    this.__generateSourceList = [
      new ListItem(0, '(CHOOSE OPTION...)', false),
      new ListItem(1, '[File]', false),
      new ListItem(2, '[Backend]', true),
    ];
  }

  //--------------------------------------------------------------------------
  // METODOS COMUNES
  //--------------------------------------------------------------------------

  queryParams(): void {
    this.route.queryParams.subscribe((params) => {
      //-----------------------------------------------------------------------------
      // LENGUAJES DE PROGRAMACION
      //-----------------------------------------------------------------------------
      this.__languajeList = [
        new _languageName(0, '(CHOOSE OPTION...)', false, ''),
        new _languageName(1, '(.NET Core   / C++)', true, 'CPP'),
        new _languageName(2, '(cpp-httplib / C++)', false, 'CWS'),
        new _languageName(3, '(Node.js     / Javascript)', false, 'JS'),
        new _languageName(4, '(Rust        / WASM)', false, 'RUSTWASM'),
      ];

      const rawLang = (params['langName'] ?? '').toString().trim().toUpperCase();
      const langName = rawLang === 'WASM' ? 'RUSTWASM' : rawLang;

      if (langName !== '') {
        let matched = false;
        for (let index = 1; index < this.__languajeList.length; index++) {
          const isMatch = this.__languajeList[index]._shortName === langName;
          this.__languajeList[index]._selected = isMatch;
          if (isMatch) {
            matched = true;
          }
        }
        if (!matched) {
          this.__languajeList[1]._selected = true; // C++ fallback
        }
      } else {
        this.__languajeList[1]._selected = true; // C++ default
      }
    });
  }

  private getSelectedLangShortName(): string {
    const selectedIndex: number =
      this._languajeList?.nativeElement?.options?.selectedIndex ?? 1;
    const item = this.__languajeList?.[selectedIndex];
    const code = (item?._shortName ?? 'CPP').toUpperCase();
    return code === 'WASM' ? 'RUSTWASM' : code;
  }

  public _fileUploadDivHiddenChanged(): void {
    const _selectedIndex: number =
      this._sourceList.nativeElement.options.selectedIndex;
    this._fileUploadDivHidden = _selectedIndex != 1;
    this.status_message.set('');
  }

  private parseMatrixToBoard(jsondata: string): number[][] {
    this._sudokuGenerated = jsondata;

    const normalized = jsondata
      .replaceAll('[', '')
      .replaceAll(']', '')
      .replaceAll('},', '|')
      .replaceAll('{', '')
      .replaceAll('}', '');

    const jsonDataArray: string[] = normalized.split('|');
    const nextBoard: number[][] = [];

    for (let i = 0; i < 9; i++) {
      const row: number[] = [];
      const rowString: string[] = jsonDataArray[i].split(',');
      for (let j = 0; j < 9; j++) {
        row.push(parseInt(rowString[j], 10));
      }
      nextBoard.push(row);
    }

    return nextBoard;
  }

  public GenerateFromBackend(): void {
    this.status_message.set('[...generating...]');

    const selectedLang = this.getSelectedLangShortName();
    let generatedSudoku: Observable<string>;

    switch (selectedLang) {
      case 'CPP':
        generatedSudoku = this._sudokuService._GetSudoku_CPP();
        break;
      case 'CWS':
        generatedSudoku = this._sudokuService._GetSudoku_CPP_WS();
        break;
      case 'JS':
        generatedSudoku = this._sudokuService._GetSudoku_NodeJS();
        break;
      case 'RUSTWASM':
        generatedSudoku = this._sudokuService._GetSudoku_Rust_WASM();
        break;
      default:
        generatedSudoku = this._sudokuService._GetSudoku_CPP();
        break;
    }

    this.sudokuSolved = false;
    this.btnGenerateCaption = '[...generating...]';

    const generatedSudokuObserver = {
      next: (jsondata: string) => {
        this.board = this.parseMatrixToBoard(jsondata);
        this.status_message.set('[Generated correctly]');
      },
      error: (err: Error) => {
        console.error(
          '[SUDOKU - GENERATE] - (ERROR) : ' + JSON.stringify(err.message),
        );
        this.btnGenerateCaption = '[GENERATE]';
        this.status_message.set('An error occurred');
      },
      complete: () => {
        this.btnGenerateCaption = '[GENERATE]';
      },
    };

    generatedSudoku.subscribe(generatedSudokuObserver);
  }

  //------------------------------------------------------
  // FILE UPLOAD METHODS / EVENT HANDLERS
  //------------------------------------------------------

  selectFile(event: any): void {
    this.selectedFiles = event.target.files;
  }

  upload(): void {
    if (this.selectedFiles) {
      const file: File | null = this.selectedFiles.item(0);

      if (file) {
        this.progress = 0;
        this.status_message.set('[...generating...]');
        this.sudokuSolved = false;
        this.btnGenerateCaption = '[...generating...]';
        this.currentFile = file;

        this._sudokuService.uploadSudoku(this.currentFile).subscribe({
          next: (event: any) => {
            if (event.type === HttpEventType.UploadProgress) {
              this.progress = Math.round((100 * event.loaded) / event.total);
            } else if (event instanceof HttpResponse) {
              this.status_message.set('[Generated correctly]');

              let jsondata = event.body;
              jsondata = jsondata.replaceAll('"', '');
              jsondata = jsondata.replace(/\\r/g, '');
              jsondata = jsondata.replace(/\\n/g, '');

              this.board = this.parseMatrixToBoard(jsondata);
            }
          },
          error: (err: any) => {
            console.error('[SUDOKU - GENERATE  FROM FILE] -  (ERROR)');
            console.error(err);
            this.progress = 0;

            if (err.error && err.error.message) {
              this.status_message.set(err.error.message);
            } else {
              this.status_message.set('unable to load file');
            }

            this.currentFile = undefined;
            this.btnGenerateCaption = '[GENERATE]';
          },
          complete: () => {
            this.btnGenerateCaption = '[GENERATE]';
            this.selectedFiles = undefined;
            this.currentFile = undefined;
          },
        });
      }
    } else {
      this.status_message.set('¨Please select a file.');
    }
  }

  public _GetSudoku(): void {
    const selectedIndex: number =
      this._sourceList.nativeElement.options.selectedIndex;

    switch (selectedIndex) {
      case 1: // FROM ARCHIVE
        this.upload();
        break;
      case 2: // FROM BACKEND
        this.GenerateFromBackend();
        break;
      default:
        return;
    }
  }

  public _SolveSudoku(): void {
    this.sudokuSolved = true;
    this.btnSolveCaption = '[...solving...]';
    this.status_message.set('[...solving...]');

    const selectedLang = this.getSelectedLangShortName();
    let solveSudoku: Observable<string>;

    switch (selectedLang) {
      case 'CPP':
        solveSudoku = this._sudokuService._SolveSudoku_CPP(this._sudokuGenerated);
        break;
      case 'CWS':
        solveSudoku = this._sudokuService._SolveSudoku_CPP_WS(this._sudokuGenerated);
        break;
      case 'JS':
        solveSudoku = this._sudokuService._SolveSudoku_NodeJS(this._sudokuGenerated);
        break;
      case 'RUSTWASM':
        solveSudoku = this._sudokuService._SolveSudoku_Rust_WASM(this._sudokuGenerated);
        break;
      default:
        solveSudoku = this._sudokuService._SolveSudoku_CPP(this._sudokuGenerated);
        break;
    }

    const solveSudokuObserver = {
      next: (jsondata: string) => {
        this.status_message.set('[Solved correctly]');
        this.board = this.parseMatrixToBoard(jsondata);
      },
      error: (err: Error) => {
        console.error(
          '[SUDOKU - SOLVE] - (ERROR) : ' + JSON.stringify(err.message),
        );
        this.status_message.set('An error occurred');
      },
      complete: () => {
        this.btnSolveCaption = '[SOLVE]';
        this.selectedFiles = undefined;
        this.currentFile = undefined;
        this.rf_searchForm.reset();
      },
    };

    solveSudoku.subscribe(solveSudokuObserver);
  }

  _GetPdf() {
    const suffix: string = this.sudokuSolved ? 'SOLVED' : 'STARTED';
    const fileName_input: string = `SUDOKU_BOARD_${suffix}`;
    let fileName_output: string = '';

    this.status_message.set('[... Generating PDF file ...]');

    this.pdfEngine
      ._GetPDF(
        this.pageTitle,
        this._sudoku_board,
        this._sudoku_board,
        fileName_input,
      )
      .subscribe({
        next: (fileName) => {
          fileName_output = fileName;
        },
        error: (error: { message: string }) => {
          this.status_message.set('An error occurred : ' + error.message);
        },
        complete: () => {
          this.status_message.set('PDF file generated correctly');
        },
      });
  }

  submitForm(form: NgForm) {
    if (form.valid) {
      const name = form.value['txtName'];
      const message = form.value['txtMessage'];
    }
  }
}
