import { HttpClient, HttpEvent, HttpRequest } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { from, Observable } from 'rxjs';
import { BaseService } from '../../__baseService/base.service';
import { ConfigService } from '../../__Utils/ConfigService/config.service';

interface WasmEngineModule {
  default: (
    input?: RequestInfo | URL | Response | BufferSource | WebAssembly.Module
  ) => Promise<unknown>;
  sudoku_generate: (clues_to_remove: number, seed: bigint) => string;
  sudoku_solve: (p_matrix: string) => string;
}

@Injectable({
  providedIn: 'root'
})
export class SudokuService extends BaseService {

  ////////////////////////////////////////////////////////////////
  // FIELDS
  ////////////////////////////////////////////////////////////////

  p_url_node_js_base: string = `${this._configService.getConfigValue('baseUrlNodeJsOcr')}`;

  private readonly wasmBasePath = 'assets/wasm/rust-wasm';
  private wasmEnginePromise: Promise<WasmEngineModule> | null = null;

  ////////////////////////////////////////////////////////////////
  // CONSTRUCTOR / INITIALIZE METHODS
  ////////////////////////////////////////////////////////////////

  constructor(public http: HttpClient, public _configService: ConfigService) {
    super();
  }

  ////////////////////////////////////////////////////////////////
  // WASM LOADER
  ////////////////////////////////////////////////////////////////



  private loadWasmEngine(): Promise<WasmEngineModule> {
    if (this.wasmEnginePromise) {
      return this.wasmEnginePromise;
    }

    const wasmJsUrl = new URL(`${this.wasmBasePath}/wasm_engine.js`, document.baseURI).href;
    const wasmBinaryUrl = new URL(`${this.wasmBasePath}/wasm_engine_bg.wasm`, document.baseURI).href;

    this.wasmEnginePromise = (async () => {
      const wasmModule = (await import(
        /* @vite-ignore */ wasmJsUrl
      )) as unknown as WasmEngineModule;
      await wasmModule.default(wasmBinaryUrl);
      return wasmModule;
    })().catch((error) => {
      this.wasmEnginePromise = null;
      throw error;
    });

    return this.wasmEnginePromise;
  }

  ////////////////////////////////////////////////////////////////
  // METHODS
  ////////////////////////////////////////////////////////////////

  _GetSudoku_NodeJS(): Observable<string> {
    const p_url: string = `${this.p_url_node_js_base}Sudoku_Generate_NodeJS`;
    const sudokuGenerated: Observable<string> = this.http.get<string>(
      p_url,
      this.HTTPOptions_JSON,
    );
    return sudokuGenerated;
  }

  _GetSudoku_CPP(): Observable<string> {
    const p_url: string = `${this._configService.getConfigValue('baseUrlNetCoreCPPEntry')}api/Algorithm/Sudoku_Generate_CPP`;
    const sudokuGenerated: Observable<string> = this.http.get<string>(p_url, this.HTTPOptions_Text);
    return sudokuGenerated;
  }

  _GetSudoku_CPP_WS(): Observable<string> {
    const p_url: string = `${this._configService.getConfigValue('baseUrlCppWSTensorflow')}api/algorithm/Sudoku_Generate_CPP`;
    const sudokuGenerated: Observable<string> = this.http.get<string>(p_url, this.HTTPOptions_Text);
    return sudokuGenerated;
  }

  _GetSudoku_Rust_WASM(cluesToRemove = 20, seed: number | bigint = Date.now()): Observable<string> {
    return from(
      this.loadWasmEngine().then((engine) =>
        engine.sudoku_generate(cluesToRemove, BigInt(seed))
      )
    );
  }

  _SolveSudoku_CPP(p_matrix: string): Observable<string> {
    const p_url: string = `${this._configService.getConfigValue('baseUrlNetCoreCPPEntry')}api/Algorithm/Sudoku_Solve_CPP?p_matrix=${p_matrix}`;
    const sudokuSolved: Observable<string> = this.http.get<string>(p_url, this.HTTPOptions_Text);
    return sudokuSolved;
  }

  _SolveSudoku_CPP_WS(p_matrix: string): Observable<string> {
    const p_url: string = `${this._configService.getConfigValue('baseUrlCppWSTensorflow')}api/algorithm/Sudoku_Solve_CPP?p_matrix=${p_matrix}`;
    const sudokuSolved: Observable<string> = this.http.get<string>(p_url, this.HTTPOptions_Text);
    return sudokuSolved;
  }

  _SolveSudoku_NodeJS(p_matrix: string): Observable<string> {
    const p_url: string = `${this.p_url_node_js_base}Sudoku_Solve_NodeJS?p_matrix=${p_matrix}`;
    const sudokuSolved: Observable<string> = this.http.get<string>(
      p_url,
      this.HTTPOptions_Text,
    );
    return sudokuSolved;
  }

  _SolveSudoku_Rust_WASM(p_matrix: string): Observable<string> {
    return from(
      this.loadWasmEngine().then((engine) => engine.sudoku_solve(p_matrix))
    );
  }

  //-------------------------------------------------------------
  // FILE UPLOAD METHODS
  //-------------------------------------------------------------
  uploadSudoku(file: File): Observable<HttpEvent<any>> {
    const formData: FormData = new FormData();
    formData.append('file', file);

    const url = `${this._configService.getConfigValue('baseUrlNetCore')}api/FileManager/Sudoku_Upload_File`;

    const req = new HttpRequest('POST', url, formData, {
      reportProgress: true,
      responseType: 'text',
    });

    return this.http.request<HttpEvent<any>>(req);
  }
}
