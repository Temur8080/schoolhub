import { Global, Module } from '@nestjs/common';
import { BranchScopeService } from './branch-scope.service';
import { ResourceAccessService } from './resource-access.service';
import { FaceMatchService } from './face-match.service';
import { StudentAccessService } from './student-access.service';
@Global()
@Module({
    providers: [BranchScopeService, ResourceAccessService, FaceMatchService, StudentAccessService],
    exports: [BranchScopeService, ResourceAccessService, FaceMatchService, StudentAccessService],
})
export class CommonModule {
}
