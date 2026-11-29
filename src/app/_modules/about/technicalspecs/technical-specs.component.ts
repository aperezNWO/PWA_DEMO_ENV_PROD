import {
  Component,
  signal,
  VERSION,
  ChangeDetectorRef
}                                              from '@angular/core';
import { ActivatedRoute                      } from '@angular/router';
import { BaseComponent                       } from '../../../_components/base/base.component';
import { PAGE_ABOUT_TECHNICAL_SPECS          } from '../../../_models/common';
import { ConfigService                       } from '../../../_services/__Utils/ConfigService/config.service';
import { SpeechService                       } from '../../../_services/__Utils/SpeechService/speech.service';
import { VersionBundle, VersionCacheService  } from '../../../_services/__Utils/VersionCacheService/version-cache.service';
import { BackendService                      } from '../../../_services/BackendService/backend.service';

export interface ServiceVersionMeta {
  type?:                 string | null;
  name:                  string;
  features?:             string | null;
  stdVersion?:           string | null;
  appVersion?:           string | null;
  apiOrServerVersion?:   string | null;
  repoLink?:             string | null;
  healthLink?:           string | null;
  moduleLink?:           string | null;
  hostingLink?:          string | null;
}

@Component({
  selector: 'app-technical-specs',
  templateUrl: './technical-specs.component.html',
  styleUrls: ['./technical-specs.component.css'],
  standalone: false
})
export class TechnicalSpecsComponent extends BaseComponent {

  _appBrand: string | undefined;
  _appVersion: string | undefined;
  _runtimeVersion: string = VERSION.full;

  _webApiAppVersion                = this.fromCache('webApiApp');
  _AlgorithmAppVersion             = this.fromCache('algorithmApp');
  _Algorithm_CPPSTDVersion         = this.fromCache('algorithmCpp');
  _ASPNETCoreCppVersion            = this.fromCache('aspNetCoreCpp');
  _OpenCvAppVersion                = this.fromCache('openCvApp');
  _OpenCvAPIVersion                = this.fromCache('openCvApi');
  _OpenCvCPPSTDVersion             = this.fromCache('openCvCpp');
  _tesseractAppVersion             = this.fromCache('tesseractApp');
  _tesseractAPIVersion             = this.fromCache('tesseractApi');
  _tesseractCPPSTDVersion          = this.fromCache('tesseractCpp');
  _TensorFlowAPPVersion            = this.fromCache('tfApp');
  _TensorFlowAPIVersion            = this.fromCache('tfApi');
  _TensorFlowCPPSTDVersion         = this.fromCache('tfCpp');
  _PythonAppVersionTF              = this.fromCache('pythonAppVersionTF');
  _PythonVersionTF                 = this.fromCache('pythonVersionTF');
  _PythonWebServerVersionTF        = this.fromCache('pythonWebServerVersionTF');
  _NodeAppVersionOcr               = this.fromCache('nodeAppVersionOcr');
  _NodeVersionOcr                  = this.fromCache('nodeVersionOcr');
  _NodeWebServerVersionOcr         = this.fromCache('nodeWebServerVersionOcr');
  _ZigAppVersion                   = this.fromCache('zigAppVersion');
  _ZigVersion                      = this.fromCache('zigVersion');
  _ZigWebServerVersion             = this.fromCache('zigWebServerVersion');
  _CppTesseractVersion             = this.fromCache('cppTesseractVersion');
  _CppTesseractAppVersion          = this.fromCache('cppTesseractAppVersion');
  _CppTesseractWebServerVersion    = this.fromCache('cppTesseractWebServerVersion');
  _CppOpenCvVersion                = this.fromCache('cppOpenCvVersion');
  _CppOpenCvAppVersion             = this.fromCache('cppOpenCvAppVersion');
  _CppOpenCvWebServerVersion       = this.fromCache('cppOpenCvWebServerVersion');
  _CppTensorflowVersion            = this.fromCache('cppTensorflowVersion');
  _CppTensorflowAppVersion         = this.fromCache('cppTensorflowAppVersion');
  _CppTensorflowWebServerVersion   = this.fromCache('cppTensorflowWebServerVersion');
  _RustAppVersion                  = this.fromCache('rustAppVersion');
  _RustVersion                     = this.fromCache('rustVersion');
  _RustWebServerVersion            = this.fromCache('rustWebServerVersion');
  _GoLangAppVersion                = this.fromCache('goLangAppVersion');
  _GoLangVersion                   = this.fromCache('goLangVersion');
  _GoLangWebServerVersion          = this.fromCache('goLangWebServerVersion');
  _DartAppVersion                  = this.fromCache('dartAppVersion');
  _DartVersion                     = this.fromCache('dartVersion');
  _DartWebServerVersion            = this.fromCache('dartWebServerVersion');
  _KotlinAppVersion                = this.fromCache('kotlinAppVersion');
  _KotlinVersion                   = this.fromCache('kotlinVersion');
  _KotlinWebServerVersion          = this.fromCache('kotlinWebServerVersion');
  //_CppAppVersion                   = this.fromCache('cppAppVersion');
  //_CppVersion                      = this.fromCache('cppVersion');
  //_CppWebServerVersion             = this.fromCache('cppWebServerVersion');
  //_PythonAppVersion                = this.fromCache('pythonAppVersion');
  //_PythonVersion                   = this.fromCache('pythonVersion');
  //_PythonWebServerVersion          = this.fromCache('pythonWebServerVersion');
  //_JavaAppVersion                  = this.fromCache('javaAppVersion');
  //_JavaVersion                     = this.fromCache('javaVersion');
  //_JavaWebServerVersion            = this.fromCache('javaWebServerVersion');
  //_NodeAppVersion                  = this.fromCache('nodeAppVersion');
  //_NodeVersion                     = this.fromCache('nodeVersion');
  //_NodeWebServerVersion            = this.fromCache('nodeWebServerVersion');
  //_SwiftAppVersion                 = this.fromCache('swiftAppVersion');
  //_SwiftVersion                    = this.fromCache('swiftVersion');
  //_SwiftWebServerVersion           = this.fromCache('swiftWebServerVersion');

    guid = signal<string>('');

    protected _githubRepo                : string | undefined = `${this.configService.getConfigValue('gitHubRepo')}`;
    protected _techDocRoot               : string | undefined = `${this.configService.getConfigValue('techDocRoot')}`;
    protected _techDoc                   : string | undefined = `${this.configService.getConfigValue('techDocRegex').replace('{techDocRoot}', this._techDocRoot ?? '')}`;

    protected __baseUrlNetCoreSwagger    : string | undefined = `${this.configService.getConfigValue('baseUrlNetCore')}swagger`;
    protected __baseUrlNetCoreRepo       : string | undefined = `${this.configService.getConfigValue('baseUrlNetCoreRepo')}`;
    protected __baseUrlNetCoreCPPSwagger : string | undefined = `${this.configService.getConfigValue('baseUrlNetCoreCPPEntry')}swagger`;
    protected __baseUrlNetCoreCPPRepo    : string | undefined = `${this.configService.getConfigValue('baseUrlNetCoreCPPEntryRepo')}`;
    protected __baseUrlNodeJsOcr         : string | undefined = `${this.configService.getConfigValue('baseUrlNodeJsOcr')}`;
    protected __baseUrlNodeJsOcrRepo     : string | undefined = `${this.configService.getConfigValue('baseUrlNodeJsOcrRepo')}`;
    protected __baseUrlCppWebServer      : string | undefined = `${this.configService.getConfigValue('baseUrlCppWebServer')}`;
    protected __baseUrlCppWebServerRepo  : string | undefined = `${this.configService.getConfigValue('baseUrlCppWebServerRepo')}`;
    protected _baseUrlPythonDjango       : string | undefined = `${this.configService.getConfigValue('baseUrlDjangoPython')}`;
    protected _PythonDjangoRepo          : string | undefined = `${this.configService.getConfigValue('baseUrlDjangoPythonRepo')}`;
    protected _baseUrlPythonDjangoTF     : string | undefined = `${this.configService.getConfigValue('baseUrlDjangoPythonTF')}`;
    protected _PythonDjangoRepoTF        : string | undefined = `${this.configService.getConfigValue('baseUrlDjangoPythonTFRepo')}`;
    //protected __baseUrlNodeJs            : string | undefined = `${this.configService.getConfigValue('baseUrlNodeJs')}`;
    //protected __baseUrlNodeJsRepo        : string | undefined = `${this.configService.getConfigValue('baseUrlNodeJsRepo')}`;

    // Lookup table array
    services: ServiceVersionMeta[] = [];

    constructor(
        private versionCache: VersionCacheService,
        private cdr: ChangeDetectorRef,
        public override configService: ConfigService,
        public override backendService: BackendService,
        public override route: ActivatedRoute,
        public override speechService: SpeechService,
    ) {
        super(configService, backendService, route, speechService, PAGE_ABOUT_TECHNICAL_SPECS);
        this._appBrand    = this.configService.getConfigValue('appBrand');
        this._appVersion  = this.configService.getConfigValue('appVersion');
        this.rebuildServicesTable();
    }

    ngOnInit(): void {
        this.versionCache.versions$.subscribe(v => {
            this.applyBundle(v);
            this.cdr.markForCheck();
        });
    }

    private applyBundle(v: VersionBundle): void {
        this._webApiAppVersion             = v.webApiApp ?? '(..loading..)';
        this._AlgorithmAppVersion          = v.algorithmApp ?? '(..loading..)';
        this._Algorithm_CPPSTDVersion      = v.algorithmCpp ?? '(..loading..)';
        this._ASPNETCoreCppVersion         = v.aspNetCoreCpp ?? '(..loading..)';
        this._tesseractAppVersion          = v.tesseractApp ?? '(..loading..)';
        this._tesseractAPIVersion          = v.tesseractApi ?? '(..loading..)';
        this._tesseractCPPSTDVersion       = v.tesseractCpp ?? '(..loading..)';
        this._OpenCvAppVersion             = v.openCvApp ?? '(..loading..)';
        this._OpenCvAPIVersion             = v.openCvApi ?? '(..loading..)';
        this._OpenCvCPPSTDVersion          = v.openCvCpp ?? '(..loading..)';
        this._TensorFlowAPPVersion         = v.tfApp ?? '(..loading..)';
        this._TensorFlowAPIVersion         = v.tfApi ?? '(..loading..)';
        this._TensorFlowCPPSTDVersion      = v.tfCpp ?? '(..loading..)';
        this._PythonAppVersionTF           = v.pythonAppVersionTF ?? '(..loading..)';
        this._PythonVersionTF              = v.pythonVersionTF ?? '(..loading..)';
        this._PythonWebServerVersionTF     = v.pythonWebServerVersionTF ?? '(..loading..)';
        this._NodeAppVersionOcr            = v.nodeAppVersionOcr  ?? '(..loading..)';
        this._NodeVersionOcr               = v.nodeVersionOcr ?? '(..loading..)';
        this._NodeWebServerVersionOcr      = v.nodeWebServerVersionOcr ?? '(..loading..)';
        this._ZigAppVersion                = v.zigAppVersion ?? '(..loading..)';
        this._ZigVersion                   = v.zigVersion ?? '(..loading..)';
        this._ZigWebServerVersion          = v.zigWebServerVersion ?? '(..loading..)';
        this._CppTesseractAppVersion        = v.cppTesseractAppVersion       ?? '(..loading..)';
        this._CppTesseractVersion           = v.cppTesseractVersion          ?? '(..loading..)';
        this._CppTesseractWebServerVersion  = v.cppTesseractWebServerVersion ?? '(..loading..)';
        this._CppTensorflowAppVersion       = v.cppTensorflowAppVersion       ?? '(..loading..)';
        this._CppTensorflowVersion          = v.cppTensorflowVersion          ?? '(..loading..)';
        this._CppTensorflowWebServerVersion = v.cppTensorflowWebServerVersion ?? '(..loading..)';
        this._RustAppVersion               = v.rustAppVersion ?? '(..loading..)';
        this._RustWebServerVersion         = v.rustWebServerVersion ?? '(..loading..)';
        this._RustVersion                  = v.rustVersion ?? '(..loading..)';
        this._GoLangAppVersion             = v.goLangAppVersion ?? '(..loading..)';
        this._GoLangVersion                = v.goLangVersion ?? '(..loading..)';
        this._GoLangWebServerVersion       = v.goLangWebServerVersion ?? '(..loading..)';
        this._DartAppVersion               = v.dartAppVersion ?? '(..loading..)';
        this._DartVersion                  = v.dartVersion ?? '(..loading..)';
        this._DartWebServerVersion         = v.dartWebServerVersion ?? '(..loading..)';
        this._KotlinAppVersion             = v.kotlinAppVersion ?? '(..loading..)';
        this._KotlinVersion                = v.kotlinVersion ?? '(..loading..)';
        this._KotlinWebServerVersion       = v.kotlinWebServerVersion ?? '(..loading..)';
        //this._PythonAppVersion             = v.pythonAppVersion ?? '(..loading..)';
        //this._PythonVersion                = v.pythonVersion ?? '(..loading..)';
        //this._PythonWebServerVersion       = v.pythonWebServerVersion ?? '(..loading..)';
        //this._JavaAppVersion               = v.javaAppVersion ?? '(..loading..)';
        //this._JavaVersion                  = v.javaVersion ?? '(..loading..)';
        //this._JavaWebServerVersion         = v.javaWebServerVersion ?? '(..loading..)';
        //this._NodeAppVersion               = v.nodeAppVersion ?? '(..loading..)';
        //this._NodeVersion                  = v.nodeVersion ?? '(..loading..)';
        //this._NodeWebServerVersion         = v.nodeWebServerVersion ?? '(..loading..)';
        //this._CppAppVersion                = v.cppAppVersion ?? '(..loading..)';
        //this._CppVersion                   = v.cppVersion ?? '(..loading..)';
        //this._CppWebServerVersion          = v.cppWebServerVersion ?? '(..loading..)';
        //this._SwiftVersion                 = v.swiftVersion ?? '(..loading..)';
        //this._SwiftAppVersion              = v.swiftAppVersion ?? '(..loading..)';
        //this._SwiftWebServerVersion        = v.swiftWebServerVersion ?? '(..loading..)';

        // Rebuild table when cache resolves
        this.rebuildServicesTable();
    }

    private rebuildServicesTable(): void {
            this.services = [
                /*{
                    type                  : '(Backend)',
                    name                  : '[App v / Python / Django]',
                    features              : '<db>',
                    appVersion            : this._PythonAppVersion,
                    stdVersion            : this._PythonVersion,
                    apiOrServerVersion    : this._PythonWebServerVersion,
                    repoLink              : this._PythonDjangoRepo,
                    healthLink            : `${this._baseUrlPythonDjango}api/docs/`,
                    moduleLink            : `${this.configService.getConfigValue('baseUrlDjangoPythonModule')}`,
                },*/
                /*
                {
                    type                 : '(Backend)',
                    name                 : '[App v. / C++ / cpp-httplib]',
                    features             : '<Algorithm>',
                    appVersion           : this._CppAppVersion,
                    stdVersion           : this._CppVersion,
                    apiOrServerVersion   : this._CppWebServerVersion,
                    repoLink             : `${this.__baseUrlCppWebServerRepo}`,
                    healthLink           : `${this.__baseUrlCppWebServer}health`,
                    moduleLink           : `${this.configService.getConfigValue('baseUrlCppWebServerModule')}`,
                }, */
                /*
                {
                    type                 : '(Backend)',
                    name                 : '[App v. / Node.js / Express]',
                    features             : '<db>',
                    appVersion           : this._NodeAppVersion,
                    stdVersion           : this._NodeVersion,
                    apiOrServerVersion   : this._NodeWebServerVersion,
                    healthLink           : `${this.__baseUrlNodeJs}api-docs`,
                    repoLink             : this.__baseUrlNodeJsRepo,
                    moduleLink           : `${this.configService.getConfigValue('baseUrlNodeJsModule')}`,
                },*/
                /*
                {
                    type                  : '(Backend)',
                    name                  : '[App v. / Java / SpringBoot]',
                    features              : '<db>',
                    appVersion            : this._JavaAppVersion,
                    stdVersion            : this._JavaVersion,
                    apiOrServerVersion    : this._JavaWebServerVersion,
                    repoLink              : `${this.configService.getConfigValue('baseUrlSpringBootJavaRepo')}`,
                    healthLink            : `${this.configService.getConfigValue('baseUrlSpringBootJava')}health`,
                    moduleLink            : `${this.configService.getConfigValue('baseUrlSpringBootJavaModule')}`,
                    },*/
                    /*
                    {
                        type                  : '(Backend)',
                        name                  : '[App v. / Swift / Vapor]',
                        features              : '<Apple lang>',
                        appVersion            : this._SwiftAppVersion,
                        stdVersion            : this._SwiftVersion,
                        apiOrServerVersion    : this._SwiftWebServerVersion,
                        repoLink              : `${this.configService.getConfigValue('baseUrlSwiftLangRepo')}`,
                        healthLink            : `${this.configService.getConfigValue('baseUrlSwiftLang')}health`,
                        moduleLink            : `${this.configService.getConfigValue('baseUrlSwiftLangModule')}`,
                        },*/
              {
                    type                  : '(Backend)',
                    name                  : '[App v / Python / Django]',
                    features              : '<Db,ML>',
                    appVersion            : this._PythonAppVersionTF,
                    stdVersion            : this._PythonVersionTF,
                    apiOrServerVersion    : this._PythonWebServerVersionTF,
                    repoLink              : this._PythonDjangoRepoTF,
                    healthLink            : `${this._baseUrlPythonDjangoTF}api/docs/`,
                    moduleLink            : `${this.configService.getConfigValue('baseUrlDjangoPythonTFModule')}`,
                    hostingLink           : `${this.configService.getConfigValue('RENDER_HOSTING')}`,
              },
              {
                  type                  : '(Backend)',
                  name                  : '[App v / Node.js / Express]',
                  features              : '<Db,Ocr>',
                  appVersion            : this._NodeAppVersionOcr,
                  stdVersion            : this._NodeVersionOcr,
                  apiOrServerVersion    : this._NodeWebServerVersionOcr,
                  healthLink            : `${this.__baseUrlNodeJsOcr}api-docs`,
                  repoLink              : this.__baseUrlNodeJsOcrRepo,
                  moduleLink            : `${this.configService.getConfigValue('baseUrlNodeJsOcrModule')}`,
                  hostingLink           : `${this.configService.getConfigValue('RENDER_HOSTING')}`,
              },
              {
                  type                  : '(Backend)',
                  name                  : '[App v. / Kotlin / SpringBoot]',
                  features              : '<Db>',
                  appVersion            : this._KotlinAppVersion,
                  stdVersion            : this._KotlinVersion,
                  apiOrServerVersion    : this._KotlinWebServerVersion,
                  repoLink              : `${this.configService.getConfigValue('baseUrlSpringBoot_KotlinRepo')}`,
                  healthLink            : `${this.configService.getConfigValue('baseUrlSpringBoot_Kotlin')}health`,
                  moduleLink            : `${this.configService.getConfigValue('baseUrlSpringBoot_KotlinModule')}`,
                  hostingLink           : `${this.configService.getConfigValue('RENDER_HOSTING')}`,
              },
              {
                    type                  : '(Backend)',
                    name                  : '[App v. / Dart / Shelf]',
                    features              : '<UIx multi OS>',
                    appVersion            : this._DartAppVersion,
                    stdVersion            : this._DartVersion,
                    apiOrServerVersion    : this._DartWebServerVersion,
                    repoLink              : `${this.configService.getConfigValue('baseUrlDartRepo')}`,
                    healthLink            : `${this.configService.getConfigValue('baseUrlDart')}health`,
                    moduleLink            : `${this.configService.getConfigValue('baseUrlDartModule')}`,
                    hostingLink           : `${this.configService.getConfigValue('RENDER_HOSTING')}`,
                },
                {
                    type                  : '(Backend)',
                    name                  : '[App v. / Rust / Actix-web]',
                    features              : '<WASM>',
                    appVersion            : this._RustAppVersion,
                    stdVersion            : this._RustVersion,
                    apiOrServerVersion    : this._RustWebServerVersion,
                    repoLink              : `${this.configService.getConfigValue('baseUrlRustLangRepo')}`,
                    healthLink            : `${this.configService.getConfigValue('baseUrlRustLang')}health`,
                    moduleLink            : `${this.configService.getConfigValue('baseUrlRustLangModule')}`,
                    hostingLink           : `${this.configService.getConfigValue('RENDER_HOSTING')}`,
                },
                {
                    type                  : '(Backend)',
                    name                  : '[App v. / GoLang / net-http]',
                    features              : '<gRPC>',
                    appVersion            : this._GoLangAppVersion,
                    stdVersion            : this._GoLangVersion,
                    apiOrServerVersion    : this._GoLangWebServerVersion,
                    repoLink              : `${this.configService.getConfigValue('baseUrlGoLangRepo')}`,
                    healthLink            : `${this.configService.getConfigValue('baseUrlGoLang')}health`,
                    moduleLink            : `${this.configService.getConfigValue('baseUrlGoLangModule')}`,
                    hostingLink           : `${this.configService.getConfigValue('RENDER_HOSTING')}`,
                },
                {
                    type                 : '(Backend)',
                    name                 : '[App v. / Zig / std.http.Server]',
                    features             : '<c++ alt>',
                    appVersion           : this._ZigAppVersion,
                    stdVersion           : this._ZigVersion,
                    apiOrServerVersion   : this._ZigWebServerVersion,
                    repoLink             : `${this.configService.getConfigValue('baseUrlZigLangRepo')}`,
                    healthLink           : `${this.configService.getConfigValue('baseUrlZigLang')}health`,
                    moduleLink           : `${this.configService.getConfigValue('baseUrlZigLangModule')}`,
                    hostingLink          : `${this.configService.getConfigValue('RENDER_HOSTING')}`,
                },
                {
                    type                 : '(Backend)',
                    name                 : '[App v. / C++ / cpp-httplib]',
                    features             : '<Algorithms>',
                    appVersion           : this._CppTensorflowAppVersion,
                    stdVersion           : this._CppTensorflowVersion,
                    apiOrServerVersion   : this._CppTensorflowWebServerVersion,
                    repoLink             : `${this.configService.getConfigValue('baseUrlCppWSTensorflowRepo')}`,
                    healthLink           : `${this.configService.getConfigValue('baseUrlCppWSTensorflow')}health`,
                    moduleLink           : `${this.configService.getConfigValue('baseUrlCppWebServerModule')}`,
                    hostingLink          : `${this.configService.getConfigValue('RENDER_HOSTING')}`,
                },
                {
                    type                 : '(Backend)',
                    name                 : '[App v. / C++ / cpp-httplib]',
                    features             : '<Tesseract>',
                    appVersion           : this._CppTesseractAppVersion,
                    stdVersion           : this._CppTesseractVersion,
                    apiOrServerVersion   : this._CppTesseractWebServerVersion,
                    repoLink             : `${this.configService.getConfigValue('baseUrlCppWSTesseractRepo')}`,
                    healthLink           : `${this.configService.getConfigValue('baseUrlCppWSTesseract')}health`,
                    moduleLink           : `${this.configService.getConfigValue('baseUrlCppWSTesseractModule')}`,
                    hostingLink          : `${this.configService.getConfigValue('RENDER_HOSTING')}`,
                },
                {
                    type                 : '(Backend)',
                    name                 : '[App v. / C++ / cpp-httplib]',
                    features             : '<Tensorflow>',
                    appVersion           : this._CppTensorflowAppVersion,
                    stdVersion           : this._CppTensorflowVersion,
                    apiOrServerVersion   : this._CppTensorflowWebServerVersion,
                    repoLink             : `${this.configService.getConfigValue('baseUrlCppWSTensorflowRepo')}`,
                    healthLink           : `${this.configService.getConfigValue('baseUrlCppWSTensorflow')}health`,
                    moduleLink           : `${this.configService.getConfigValue('baseUrlCppWSTensorflowModule')}`,
                    hostingLink          : `${this.configService.getConfigValue('RENDER_HOSTING')}`,
                },
                {
                    type                 : '(Backend)',
                    name                 : '[App v. / C++ / cpp-httplib]',
                    features             : '<OpenCv>',
                    appVersion           : this._CppOpenCvAppVersion,
                    stdVersion           : this._CppOpenCvVersion,
                    apiOrServerVersion   : this._CppOpenCvWebServerVersion,
                    repoLink             : `${this.configService.getConfigValue('baseUrlCppWSOpenCvRepo')}`,
                    healthLink           : `${this.configService.getConfigValue('baseUrlCppWSOpenCv')}health`,
                    moduleLink           : `${this.configService.getConfigValue('baseUrlCppWSOpenCvModule')}`,
                    hostingLink          : `${this.configService.getConfigValue('RENDER_HOSTING')}`,
                },
                {
                    type               : '(Backend)',
                    name               : '[App v. / .NET  v.]',
                    features           : '<x32,C#,SQL>',
                    appVersion         : this._webApiAppVersion,
                    apiOrServerVersion : '5.0',
                    healthLink         : this.__baseUrlNetCoreSwagger,
                    repoLink           : this.__baseUrlNetCoreRepo,
                    moduleLink         : `${this.configService.getConfigValue('baseUrlNetCoreModule')}`,
                    hostingLink        : `${this.configService.getConfigValue('baseUrlNetCoreModuleHosting')}`,
                },
                {
                    type               : '(Backend)',
                    name               : '[App v. / .NET  v.]',
                    features           : '<x64,C++>',
                    appVersion         : this._ASPNETCoreCppVersion,
                    repoLink           : this.__baseUrlNetCoreCPPRepo,
                    apiOrServerVersion : '8.0',
                    healthLink         : this.__baseUrlNetCoreCPPSwagger,
                    moduleLink         : `${this.configService.getConfigValue('baseUrlNetCoreCPPEntryModule')}`,
                    hostingLink        : `${this.configService.getConfigValue('baseUrlNetCoreCPPEntryModuleHosting')}`,
                },
                {
                    type                  : '(DLL C++)',
                    name                  : '[App v. / Std v.]',
                    features              : '<Algorithm>',
                    appVersion            : this._AlgorithmAppVersion,
                    apiOrServerVersion    : this._Algorithm_CPPSTDVersion,
                    repoLink              : `${this.configService.getConfigValue('baseUrlNetCoreCPPAlgorithmRepo')}`,
                    moduleLink            : `${this.configService.getConfigValue('baseUrlNetCoreCPPAlgorithmModule')}`,
                    hostingLink           : `${this.configService.getConfigValue('baseUrlNetCoreCPPAlgorithmHosting')}`,
                },
                {
                    type                : '(DLL C++)',
                    name                : '[App v. / Std v. / API v.]',
                    features            : '<Tesseract>',
                    appVersion          : this._tesseractAppVersion,
                    stdVersion          : this._tesseractCPPSTDVersion,
                    apiOrServerVersion  : this._tesseractAPIVersion,
                    repoLink            : `${this.configService.getConfigValue('baseUrlNetCoreCPPTesseractRepo')}`,
                    moduleLink          : `${this.configService.getConfigValue('baseUrlNetCoreCPPTesseractModule')}`,
                    hostingLink         : `${this.configService.getConfigValue('baseUrlNetCoreCPPTesseractHosting')}`,
                },
                {
                    type               : '(DLL C++)',
                    name               : '[App v. / Std v. / API v.]',
                    features           : '<Tensorflow>',
                    appVersion         : this._TensorFlowAPPVersion,
                    stdVersion         : this._TensorFlowCPPSTDVersion,
                    apiOrServerVersion : this._TensorFlowAPIVersion,
                    repoLink           : `${this.configService.getConfigValue('baseUrlNetCoreCPPTensorflowRepo')}`,
                    moduleLink         : `${this.configService.getConfigValue('baseUrlNetCoreCPPTensorflowModule')}`,
                    hostingLink        : `${this.configService.getConfigValue('baseUrlNetCoreCPPTensorflowHosting')}`,
                },
                {
                    type               : '(DLL C++)',
                    name               : '[App v. / Std v. / API v.]',
                    features           : '<OpenCv>',
                    appVersion         : this._OpenCvAppVersion,
                    stdVersion         : this._OpenCvCPPSTDVersion,
                    apiOrServerVersion : this._OpenCvAPIVersion,
                    repoLink           : `${this.configService.getConfigValue('baseUrlNetCoreCPPOpenCvRepo')}`,
                    moduleLink         : `${this.configService.getConfigValue('baseUrlNetCoreCPPOpenCvModule')}`,
                    hostingLink        : `${this.configService.getConfigValue('baseUrlNetCoreCPPOpenCvHosting')}`,
                }
            ];
    }

    setNewGuid(): string {
        const guid = this.configService.generateGuid();
        this.guid.set(guid);
        return guid;
    }

    async generateNewGuid(): Promise<void> {
        try {
            await navigator.clipboard.writeText(this.setNewGuid());
            alert('Text copied to clipboard!');
        } catch (error) {
            console.error('Failed to copy text: ', error);
            alert('Failed to copy text.');
        }
    }

    private fromCache(key: keyof VersionBundle): string {
        try {
            const raw = localStorage.getItem('version-cache');
            if (!raw) return '(..loading..)';
            const v = JSON.parse(raw) as VersionBundle;
            return v[key] ?? '(..loading..)';
        } catch {
            return '(..loading..)';
        }
    }
}
